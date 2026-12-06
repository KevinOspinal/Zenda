// @ts-check
// Lógica de los pedidos: crear, agregar y quitar ítems, enviar a cocina, cobrar y anular.
// También los domicilios: corregir sus datos, despacharlos con un domiciliario, entregarlos y
// liquidar lo que cobró el domiciliario.
//
// Un domicilio se paga de una de dos formas, elegida al tomar el pedido (formaPago):
// - anticipado: se cobra antes de salir; solo se despacha pagado y termina al entregarse.
// - contra_entrega: no se cobra antes de salir. El domiciliario cobra al entregar y el
//   domicilio queda "por liquidar" (entregado sin cobrar) hasta que la caja recibe el dinero.
//
// Tipos de pedido: de mesa, de mostrador (comer ahí o recoger) y a domicilio. Cada pedido
// lleva un número del día (#1, #2...) que identifica los que no tienen mesa.
//
// Ciclo de un pedido:
//   abierto → enviado_a_cocina → pagado
//      └──────────┴──────────────→ anulado
// Se puede cobrar desde "abierto" (comidas rápidas: el cliente paga antes de que cocinen).
// El estado de cocina de cada ítem avanza por separado: pendiente → preparando → listo → entregado.
// Cada paso lo marca quien lo ve: la cocina sabe cuándo un plato está listo y el mesero, cuándo
// llegó a la mesa (ver revisarPermisoCocina).
//
// Seguridad: PostgreSQL revisa las llaves foráneas sin aplicar RLS, así que toda mesa,
// producto o cliente que llega en la petición se busca primero dentro del negocio activo.
import { Prisma } from '@prisma/client';
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { aDecimal, formatearPesos, redondearMonto, sumar } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { ZONA_HORARIA } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';
import {
  descontarInventarioPorVenta,
  devolverInventarioPorAnulacion,
} from '../inventario/movimientos.js';
import {
  buscarTurnoAbierto,
  exigirQuePuedaUsarElTurno,
  turnoParaTomarPedido,
} from '../caja/turnoAbierto.js';
import { quienAutoriza } from '../autorizaciones/autorizaciones.service.js';
import { exigirQueTengaModulo, tieneModulo } from '../negocios/modulosDelNegocio.js';
import { tipoDelNegocio } from '../negocios/nichoDelNegocio.js';
import {
  GRUPOS_DEL_PRODUCTO,
  gruposParaPedir,
  revisarOpcionesElegidas,
} from '../opciones/opcionesDeProductos.js';
import {
  aplicarPromociones,
  aplicarPromocionesAlPedido,
  descuentosDeLosPlatos,
} from '../promociones/promociones.service.js';
import { puntosDeLaVenta, revertirPuntosDeLaVenta } from '../puntos/puntos.service.js';
import { calcularLinea, calcularTotalesPedido, obtenerTasaImpuesto } from './calculoImpuestos.js';
import { calcularPropinaSugerida } from './propina.js';
import { emitirReciboSiNoFactura } from './recibos.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/**
 * @typedef {{ productoId: string, cantidad: string, notas?: string, opciones?: string[],
 *   claveIdempotencia?: string }} DatosItem
 */
/** @typedef {'efectivo' | 'tarjeta' | 'transferencia' | 'otro' | 'puntos'} MetodoPago */
/** @typedef {{ metodo: MetodoPago, monto: string, referencia?: string, recibido?: string }} DatosPago */
/** @typedef {'pendiente' | 'preparando' | 'listo' | 'entregado'} EstadoCocina */
/** @typedef {'mesa' | 'mostrador' | 'domicilio'} TipoPedido */
/**
 * @typedef {object} DatosEntrega
 * @property {string} telefono
 * @property {string} direccion
 * @property {string} [indicaciones]
 * @property {'anticipado' | 'contra_entrega'} formaPago
 * @property {string} [pagaCon] Con cuánto paga el cliente en efectivo (solo contra entrega).
 * @property {string} [ubicacionUrl] Enlace de Google Maps o Waze que mandó el cliente.
 */
/**
 * @typedef {object} DatosNuevoPedido
 * @property {TipoPedido} tipo
 * @property {string} [mesaId] Solo pedidos de mesa.
 * @property {'local' | 'whatsapp' | 'telefono' | 'otro'} origen
 * @property {string} [nombreCliente]
 * @property {DatosEntrega} [entrega] Solo domicilios.
 * @property {string} [valorDomicilio] Solo domicilios; si no llega, el del negocio.
 * @property {string} [uuidOffline]
 * @property {DatosItem[]} items
 */

/** Estados en los que el pedido todavía se puede modificar o cobrar. */
const ESTADOS_ABIERTOS = /** @type {const} */ (['abierto', 'enviado_a_cocina']);

/** Orden de los estados de cocina: un ítem solo puede avanzar, nunca retroceder. */
const ORDEN_COCINA = /** @type {const} */ (['pendiente', 'preparando', 'listo', 'entregado']);

/** Roles que marcan un plato como "preparando" o "listo". El mesero no: eso lo sabe la cocina. */
const PREPARAN = /** @type {const} */ ([
  'cocina',
  'cajero',
  'administrador',
  'dueno',
  'administrador_zenda',
]);

/** Horas que la cocina sigue viendo un pedido cobrado que aún tiene platos por entregar. */
const HORAS_COBRADO_EN_COCINA = 12;

/**
 * Roles que registran domicilios y ven sus datos de entrega. Son datos personales (Ley 1581):
 * el mesero y la cocina no los necesitan. El domiciliario solo ve los de sus entregas en curso
 * (ver veDatosDeEntrega).
 */
const MANEJAN_DOMICILIOS = /** @type {const} */ ([
  'cajero',
  'supervisor',
  'administrador',
  'dueno',
  'administrador_zenda',
]);

/** Horas que un domicilio sin entregar sigue en la lista de la caja. */
const HORAS_DOMICILIO_EN_CURSO = 24;

/** La entrega de un domicilio con el domiciliario que la lleva. */
const DETALLE_ENTREGA = /** @type {const} */ ({
  include: {
    domiciliario: { select: { id: true, nombre: true, telefono: true, usuarioId: true } },
  },
});

/**
 * Lo que se devuelve de un pedido: sus ítems con el nombre del producto, sus pagos y la mesa.
 * El porcentaje de propina del negocio se usa para calcular la propina sugerida (ver `presentarPedido`).
 */
/**
 * Quién tomó el pedido: su nombre y su rol. Si no lo tomó un mesero (sino la caja, el dueño o
 * un administrador), no tiene un mesero asignado y sus platos los puede llevar cualquier mesero.
 */
const TOMADO_POR = /** @type {const} */ ({ select: { nombre: true, rol: true } });

const DETALLE_PEDIDO = /** @type {const} */ ({
  items: {
    // En el orden en que se agregaron.
    orderBy: [{ creadoEn: 'asc' }, { id: 'asc' }],
    include: {
      producto: { select: { nombre: true } },
      // La promoción que le hizo el descuento, si tuvo.
      promocion: { select: { nombre: true } },
      // Las opciones elegidas (término, adiciones...), como se vendieron.
      opciones: {
        orderBy: { orden: 'asc' },
        // opcionId: la opción del menú (null si se borró); sirve para volver a pedir igual.
        select: { id: true, opcionId: true, grupo: true, nombre: true, precioExtra: true },
      },
    },
  },
  pagos: { orderBy: { creadoEn: 'asc' } },
  mesa: { select: { id: true, nombre: true, estado: true } },
  mesero: TOMADO_POR,
  cliente: { select: { id: true, nombre: true, tipoDocumento: true, numeroDocumento: true } },
  entrega: DETALLE_ENTREGA,
  // Solo en negocios que no facturan electrónicamente (ver recibos.js).
  recibo: { select: { numero: true, emitidoEn: true, encabezado: true } },
  tenant: { select: { propinaSugerida: true } },
});

// ───────────────────────────── Crear y consultar ─────────────────────────────

/**
 * Crea un pedido de mesa, de mostrador o a domicilio, opcionalmente con sus primeros ítems.
 * Un domicilio lo registra la caja (maneja datos personales) y suma su valor al total.
 *
 * Si llega un `uuidOffline` que ya existe, devuelve el pedido existente sin crear otro:
 * así una venta hecha sin internet no se duplica cuando la app la reenvía.
 *
 * @param {DatosSesion} sesion
 * @param {DatosNuevoPedido} datos
 * @returns {Promise<{ pedido: object, creado: boolean }>} `creado` es false si ya existía.
 * @throws {AppError} 403 si quien registra un domicilio no es de la caja o si el plan del
 *   negocio no trae domicilios.
 */
export async function crearPedido(sesion, datos) {
  const { tipo, mesaId, origen, nombreCliente, entrega, valorDomicilio, uuidOffline, items } =
    datos;
  if (tipo === 'domicilio') exigirQueManejeDomicilios(sesion.rol);

  try {
    return await conNegocio(sesion.tenantId, async (tx) => {
      // 1. Idempotencia: si el pedido ya llegó antes, se devuelve tal cual.
      if (uuidOffline) {
        const existente = await buscarPorUuidOffline(tx, sesion.tenantId, uuidOffline, sesion);
        if (existente) return { pedido: existente, creado: false };
      }

      // 2. Un domicilio nuevo necesita el módulo de domicilios en el plan del negocio. Va
      //    después de la idempotencia: un domicilio que ya se creó se devuelve aunque el
      //    módulo se haya apagado después.
      if (tipo === 'domicilio') await exigirQueTengaModulo(tx, sesion.tenantId, 'domicilios');

      // 3. Debe haber caja abierta: todo pedido pertenece a un turno (en un supermercado, el de
      //    la caja que tiene abierta quien lo toma).
      const turno = await turnoParaTomarPedido(tx, sesion);
      if (!turno) {
        throw new AppError(409, 'CAJA_CERRADA', 'Abra la caja antes de tomar pedidos');
      }

      // 4. La mesa debe ser del negocio y no tener otro pedido abierto.
      if (mesaId) await ocuparMesa(tx, mesaId);

      // 5. Número del día y, en domicilios, su valor (el del negocio si no llega otro).
      const numero = await siguienteNumeroDelDia(tx, sesion.tenantId);
      const valor =
        tipo === 'domicilio'
          ? (valorDomicilio ?? (await valorDomicilioDelNegocio(tx, sesion.tenantId)))
          : '0';

      // 6. Crear el pedido (con sus datos de entrega si es domicilio) y agregar sus ítems.
      const pedido = await tx.pedido.create({
        data: {
          tenantId: sesion.tenantId,
          turnoId: turno.id,
          meseroId: sesion.usuarioId,
          mesaId,
          uuidOffline,
          tipo,
          origen,
          numero,
          nombreCliente,
          valorDomicilio: valor,
          ...(entrega ? { entrega: { create: { tenantId: sesion.tenantId, ...entrega } } } : {}),
        },
      });
      await agregarItems(tx, sesion.tenantId, pedido.id, items);
      // El domicilio suma al total aunque todavía no haya productos.
      if (tipo === 'domicilio') await recalcularTotales(tx, pedido.id);

      return { pedido: await cargarPedido(tx, pedido.id, sesion), creado: true };
    });
  } catch (error) {
    // Dos envíos simultáneos del mismo pedido offline: el índice único frena al segundo.
    if (uuidOffline && esViolacionDeUnicidad(error)) {
      const existente = await conNegocio(sesion.tenantId, (tx) =>
        buscarPorUuidOffline(tx, sesion.tenantId, uuidOffline, sesion),
      );
      if (existente) return { pedido: existente, creado: false };
    }
    throw error;
  }
}

/**
 * Lista pedidos, del más reciente al más antiguo (máximo 100).
 * - `activos`: solo los que aún no se cobran ni se anulan (abiertos y en cocina).
 * - `cocina`: las comandas del tablero de cocina (ver filtroComandasDeCocina).
 * - `domicilios`: los domicilios en curso, sin entregar, con sus ítems (solo la caja).
 * - `incluirItems`: agrega los ítems de cada pedido, para que el mapa de mesas y la cocina
 *   no tengan que pedir el detalle de cada uno.
 * @param {DatosSesion} sesion
 * @param {{ estado?: 'abierto' | 'enviado_a_cocina' | 'pagado' | 'anulado', mesaId?: string,
 *   activos?: boolean, cocina?: boolean, domicilios?: boolean, incluirItems?: boolean }} filtros
 * @throws {AppError} 403 si pide los domicilios alguien que no es de la caja.
 */
export function listarPedidos(
  sesion,
  { estado, mesaId, activos = false, cocina = false, domicilios = false, incluirItems = false },
) {
  const esDomiciliario = sesion.rol === 'domiciliario';
  if (esDomiciliario && !domicilios) {
    throw new AppError(403, 'SIN_PERMISO', 'El domiciliario solo consulta sus entregas');
  }
  if (domicilios && !esDomiciliario) exigirQueManejeDomicilios(sesion.rol);
  let filtroDeEstado;
  // Al domiciliario solo le llegan las entregas que lleva él.
  if (domicilios)
    filtroDeEstado = filtroDomiciliosEnCurso(esDomiciliario ? sesion.usuarioId : null);
  else if (cocina) filtroDeEstado = filtroComandasDeCocina();
  else filtroDeEstado = { estado: activos ? { in: [...ESTADOS_ABIERTOS] } : estado };
  const veEntregas = MANEJAN_DOMICILIOS.some((rol) => rol === sesion.rol) || esDomiciliario;
  return conNegocio(sesion.tenantId, (tx) =>
    tx.pedido.findMany({
      where: { mesaId, ...filtroDeEstado },
      orderBy: { abiertoEn: 'desc' },
      take: 100,
      include: {
        mesa: { select: { id: true, nombre: true } },
        mesero: TOMADO_POR,
        ...(incluirItems || domicilios ? { items: DETALLE_PEDIDO.items } : {}),
        // Los datos de entrega, solo para la caja (ver MANEJAN_DOMICILIOS).
        ...(veEntregas ? { entrega: DETALLE_ENTREGA } : {}),
      },
    }),
  );
}

/**
 * @param {DatosSesion} sesion
 * @param {string} id
 */
export function obtenerPedido(sesion, id) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const pedido = await tx.pedido.findUnique({ where: { id }, include: DETALLE_PEDIDO });
    if (!pedido) throw errorPedidoNoEncontrado();
    // El domiciliario solo consulta los domicilios que lleva él.
    if (sesion.rol === 'domiciliario' && !esSuEntrega(pedido, sesion)) {
      throw errorPedidoNoEncontrado();
    }
    return presentarPedido(pedido, sesion);
  });
}

// ───────────────────────────── Ítems ─────────────────────────────

/**
 * Agrega un ítem a un pedido abierto y recalcula los totales.
 *
 * Si llega una `claveIdempotencia` que ya se usó, no lo agrega otra vez: devuelve el pedido
 * como está. Así, cuando la señal se cae y la app reintenta el mismo toque, el plato no se
 * duplica en la cuenta ni en la cocina.
 *
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {DatosItem} item
 * @returns {Promise<{ pedido: object, agregado: boolean }>} `agregado` es false si ese toque
 *   ya había llegado.
 */
export async function agregarItem(sesion, pedidoId, item) {
  const { claveIdempotencia } = item;
  try {
    return await conNegocio(sesion.tenantId, async (tx) => {
      // 1. Idempotencia: si este mismo toque ya llegó, se devuelve el pedido tal cual.
      if (claveIdempotencia && (await existeItemConClave(tx, sesion.tenantId, claveIdempotencia))) {
        return { pedido: await cargarPedidoExistente(tx, pedidoId, sesion), agregado: false };
      }

      // 2. El pedido debe seguir abierto: agregar y recalcular.
      await buscarPedidoAbierto(tx, pedidoId);
      await agregarItems(tx, sesion.tenantId, pedidoId, [item]);
      return { pedido: await cargarPedido(tx, pedidoId, sesion), agregado: true };
    });
  } catch (error) {
    // Dos envíos simultáneos del mismo toque: el índice único frena al segundo.
    if (claveIdempotencia && esViolacionDeUnicidad(error)) {
      const pedido = await conNegocio(sesion.tenantId, (tx) =>
        cargarPedidoExistente(tx, pedidoId, sesion),
      );
      return { pedido, agregado: false };
    }
    throw error;
  }
}

/**
 * Quita un ítem que la cocina todavía no ha empezado a preparar.
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {string} itemId
 */
export function quitarItem(sesion, pedidoId, itemId) {
  return conNegocio(sesion.tenantId, async (tx) => {
    await buscarPedidoAbierto(tx, pedidoId);
    const item = await buscarItem(tx, pedidoId, itemId);

    if (item.estadoCocina !== 'pendiente') {
      throw new AppError(
        409,
        'ITEM_EN_PREPARACION',
        'La cocina ya empezó a preparar este ítem; no se puede quitar',
      );
    }

    await tx.itemPedido.delete({ where: { id: itemId } });
    await recalcularTotales(tx, pedidoId);
    return cargarPedido(tx, pedidoId, sesion);
  });
}

/**
 * Avanza el estado de cocina de un ítem (pendiente → preparando → listo → entregado).
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {string} itemId
 * @param {Exclude<EstadoCocina, 'pendiente'>} estadoCocina
 */
export function cambiarEstadoCocina(sesion, pedidoId, itemId, estadoCocina) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const pedido = await tx.pedido.findUnique({ where: { id: pedidoId } });
    if (!pedido) throw errorPedidoNoEncontrado();
    revisarPermisoCocina(sesion.rol, estadoCocina, pedido);
    if (pedido.estado === 'anulado') {
      throw new AppError(409, 'PEDIDO_ANULADO', 'El pedido está anulado');
    }

    // Un ítem nunca retrocede: lo que ya salió de cocina no vuelve a "pendiente".
    const item = await buscarItem(tx, pedidoId, itemId);
    if (ORDEN_COCINA.indexOf(estadoCocina) <= ORDEN_COCINA.indexOf(item.estadoCocina)) {
      throw new AppError(
        409,
        'CAMBIO_COCINA_INVALIDO',
        `El ítem está "${item.estadoCocina}" y no puede pasar a "${estadoCocina}"`,
      );
    }

    await tx.itemPedido.update({ where: { id: itemId }, data: { estadoCocina } });

    // Un pedido cobrado ocupa la mesa hasta que llegan sus platos: con el último, se libera.
    if (estadoCocina === 'entregado' && pedido.estado === 'pagado' && pedido.mesaId) {
      await actualizarEstadoMesa(tx, pedido.mesaId);
    }
    return cargarPedido(tx, pedidoId, sesion);
  });
}

/** Estados desde los que cada plato avanza cuando se cambian todos a la vez. */
const AVANZAN_A = Object.freeze({
  listo: /** @type {const} */ (['pendiente', 'preparando']),
  entregado: /** @type {const} */ (['listo']),
});

/**
 * Avanza de una vez todos los platos de un pedido que pueden pasar a ese estado:
 * - "listo": los pendientes y los que se preparan ("Todo listo" de la cocina).
 * - "entregado": los que ya están listos ("Entregar todo" del mesero, "Ya salió" en
 *   mostrador). Lo que sigue en preparación se queda: se entrega cuando esté listo.
 * Aplica las mismas reglas de quién marca cada paso (revisarPermisoCocina). Así un solo
 * cambio genera un solo aviso, en lugar de uno por plato.
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {'listo' | 'entregado'} estadoCocina
 * @returns {Promise<{ pedido: any, cambiados: string[] }>} El pedido y los platos que cambiaron.
 * @throws {AppError} 409 NADA_QUE_AVANZAR si ningún plato puede pasar a ese estado.
 */
export function cambiarEstadoCocinaDelPedido(sesion, pedidoId, estadoCocina) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. El pedido existe, quien lo pide puede marcar ese paso y no está anulado.
    const pedido = await tx.pedido.findUnique({ where: { id: pedidoId } });
    if (!pedido) throw errorPedidoNoEncontrado();
    revisarPermisoCocina(sesion.rol, estadoCocina, pedido);
    if (pedido.estado === 'anulado') {
      throw new AppError(409, 'PEDIDO_ANULADO', 'El pedido está anulado');
    }

    // 2. Los platos que pueden avanzar a ese estado.
    const platos = await tx.itemPedido.findMany({
      where: { pedidoId, estadoCocina: { in: [...AVANZAN_A[estadoCocina]] } },
      select: { id: true },
    });
    if (platos.length === 0) {
      throw new AppError(
        409,
        'NADA_QUE_AVANZAR',
        estadoCocina === 'listo'
          ? 'Este pedido no tiene platos por terminar'
          : 'Este pedido no tiene platos listos para entregar',
      );
    }

    // 3. Avanzarlos todos en una sola instrucción.
    const cambiados = platos.map((plato) => plato.id);
    await tx.itemPedido.updateMany({ where: { id: { in: cambiados } }, data: { estadoCocina } });

    // 4. Un pedido cobrado ocupa la mesa hasta que llegan sus platos: con el último, se libera.
    if (estadoCocina === 'entregado' && pedido.estado === 'pagado' && pedido.mesaId) {
      await actualizarEstadoMesa(tx, pedido.mesaId);
    }
    return { pedido: await cargarPedido(tx, pedidoId, sesion), cambiados };
  });
}

/**
 * Envía el pedido a cocina. Repetirlo no es un error (por ejemplo, tras agregar más ítems).
 * Si es de mesa, la mesa queda ocupada hasta que se entreguen sus platos, aunque ya se cobró.
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 */
export function enviarACocina(sesion, pedidoId) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Cualquier pedido sin anular. También uno ya cobrado: por ejemplo, un domicilio que
    //    se pagó por transferencia antes de mandarlo a cocina. Ese sigue "pagado".
    const pedido = await tx.pedido.findUnique({ where: { id: pedidoId } });
    if (!pedido) throw errorPedidoNoEncontrado();
    if (pedido.estado === 'anulado') {
      throw new AppError(409, 'PEDIDO_ANULADO', 'El pedido está anulado');
    }

    const cantidadItems = await tx.itemPedido.count({ where: { pedidoId } });
    if (cantidadItems === 0) {
      throw new AppError(409, 'PEDIDO_VACIO', 'Agregue productos antes de enviar a cocina');
    }

    // 2. Se guarda la hora del primer envío; reenviar (tras agregar ítems) no la cambia.
    await tx.pedido.update({
      where: { id: pedidoId },
      data: {
        ...(pedido.estado === 'pagado'
          ? {}
          : { estado: /** @type {const} */ ('enviado_a_cocina') }),
        enviadoACocinaEn: pedido.enviadoACocinaEn ?? new Date(),
      },
    });

    // 3. La mesa espera los platos: sigue ocupada (o vuelve a estarlo) hasta que lleguen.
    if (pedido.mesaId) await actualizarEstadoMesa(tx, pedido.mesaId);
    return cargarPedido(tx, pedidoId, sesion);
  });
}

/**
 * Divide la cuenta: pasa ítems (completos o parte de sus unidades) a un pedido nuevo en la
 * misma mesa. Cada cuenta se cobra por separado, y así cada persona puede tener su factura.
 *
 * Los ítems conservan su precio, impuesto, notas, opciones y estado de cocina. Los totales de ambos
 * pedidos se recalculan. La mesa sigue ocupada hasta que se cobren todas sus cuentas y se
 * entreguen sus platos.
 *
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {{ items: { itemId: string, cantidad: string }[] }} datos
 * @returns {Promise<{ original: object, nuevo: object }>}
 * @throws {AppError} 409 si el pedido ya se cobró o anuló; 404 si un ítem no es del pedido;
 *   422 si se piden más unidades de las que hay o si se intenta pasar toda la cuenta.
 */
export function dividirPedido(sesion, pedidoId, { items }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1 a 3. El pedido abierto, cada ítem y sus unidades, y que la original conserve algo.
    const { original, movimientos } = await revisarDivision(tx, pedidoId, items);

    // 4. Crear la cuenta nueva en la misma mesa, turno y estado.
    const nuevo = await tx.pedido.create({
      data: {
        tenantId: sesion.tenantId,
        turnoId: original.turnoId,
        meseroId: original.meseroId,
        mesaId: original.mesaId,
        estado: original.estado,
        tipo: original.tipo,
        origen: original.origen,
        nombreCliente: original.nombreCliente,
        // Los platos que pasan ya estaban en la cocina: la cuenta nueva también se ve allá.
        enviadoACocinaEn: original.enviadoACocinaEn,
        numero: await siguienteNumeroDelDia(tx, sesion.tenantId),
      },
    });

    // 5. Mover los ítems: completos se reasignan; parciales se reparten en dos.
    for (const { item, cantidad } of movimientos) {
      if (cantidad.equals(item.cantidad)) {
        await tx.itemPedido.update({ where: { id: item.id }, data: { pedidoId: nuevo.id } });
      } else {
        await tx.itemPedido.update({
          where: { id: item.id },
          data: { cantidad: aDecimal(item.cantidad).minus(cantidad) },
        });
        await tx.itemPedido.create({
          data: {
            tenantId: sesion.tenantId,
            pedidoId: nuevo.id,
            productoId: item.productoId,
            cantidad,
            precioUnitario: item.precioUnitario,
            tasaImpuesto: item.tasaImpuesto,
            costoUnitario: item.costoUnitario,
            estadoCocina: item.estadoCocina,
            notas: item.notas,
            // La misma hora en que se pidió: de ella depende la hora feliz de las promociones.
            creadoEn: item.creadoEn,
            // Las unidades que pasan llevan las mismas opciones, con el mismo precio.
            opciones: {
              create: item.opciones.map(({ id: _id, itemId: _itemId, ...opcion }) => opcion),
            },
          },
        });
      }
    }

    // 6. Recalcular los totales de ambas cuentas.
    await recalcularTotales(tx, pedidoId);
    await recalcularTotales(tx, nuevo.id);

    return {
      original: await cargarPedido(tx, pedidoId, sesion),
      nuevo: await cargarPedido(tx, nuevo.id, sesion),
    };
  });
}

/**
 * La vista previa de dividir la cuenta: el total y el ahorro con promociones que tendría cada
 * cuenta, sin dividir nada. Las promociones se calculan con los platos de cada cuenta, como al
 * dividir (un 2x1 vale solo si las dos unidades quedan en la misma), con las mismas reglas.
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {{ items: { itemId: string, cantidad: string }[] }} datos Lo mismo que para dividir.
 * @returns {Promise<{ original: CuentaSimulada, nuevo: CuentaSimulada }>}
 * @throws {AppError} Los mismos errores que dividirPedido.
 */
export function simularDivision(sesion, pedidoId, { items }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const { itemsDelPedido, movimientos } = await revisarDivision(tx, pedidoId, items);

    // Las dos cuentas como quedarían: lo que se queda en la original y lo que pasa a la nueva.
    /** @type {typeof itemsDelPedido} */
    const quedan = [];
    /** @type {typeof itemsDelPedido} */
    const pasan = [];
    for (const item of itemsDelPedido) {
      const movidas = movimientos.find((m) => m.item.id === item.id)?.cantidad ?? aDecimal(0);
      const restan = aDecimal(item.cantidad).minus(movidas);
      if (restan.greaterThan(0)) quedan.push({ ...item, cantidad: new Prisma.Decimal(restan) });
      if (movidas.greaterThan(0)) {
        pasan.push({ ...item, id: `${item.id}:nueva`, cantidad: new Prisma.Decimal(movidas) });
      }
    }

    const conModulo = await tieneModulo(tx, sesion.tenantId, 'promociones');
    return {
      original: await cuentaSimulada(tx, quedan, conModulo),
      nuevo: await cuentaSimulada(tx, pasan, conModulo),
    };
  });
}

/**
 * Lo que muestra la vista previa de una cuenta dividida.
 * @typedef {{ total: string, ahorro: string }} CuentaSimulada
 */

/**
 * El total y el ahorro con promociones de unos ítems como si fueran una cuenta.
 * @param {TransaccionPrisma} tx
 * @param {Awaited<ReturnType<typeof revisarDivision>>['itemsDelPedido']} items
 * @param {boolean} conModulo
 * @returns {Promise<CuentaSimulada>}
 */
async function cuentaSimulada(tx, items, conModulo) {
  const descuentos = await descuentosDeLosPlatos(tx, items, { conModulo });
  const conDescuento = items.map((item) => ({
    ...item,
    descuento: new Prisma.Decimal(descuentos.get(item.id)?.descuento ?? 0),
  }));
  const totales = calcularTotalesPedido(conDescuento.flatMap(lineasDelItem));
  return {
    total: aDecimal(totales.total).toString(),
    ahorro: sumar(conDescuento.map((item) => item.descuento)).toFixed(2),
  };
}

/**
 * Revisa una división de la cuenta antes de hacerla (o de mostrarla):
 * 1. El pedido debe estar abierto, y un domicilio no se divide (tiene una sola entrega).
 * 2. Cada ítem es del pedido y no se pasan más unidades de las que tiene.
 * 3. La cuenta original no puede quedar vacía: eso no es dividir, es cambiar de cuenta.
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 * @param {{ itemId: string, cantidad: string }[]} items
 */
async function revisarDivision(tx, pedidoId, items) {
  // 1. El pedido abierto.
  const original = await buscarPedidoAbierto(tx, pedidoId);
  if (original.tipo === 'domicilio') {
    throw new AppError(409, 'DOMICILIO_NO_SE_DIVIDE', 'Un domicilio se cobra completo');
  }
  const itemsDelPedido = await tx.itemPedido.findMany({
    where: { pedidoId },
    include: { opciones: true },
  });

  // 2. Cada ítem y las unidades que se mueven.
  const movimientos = items.map(({ itemId, cantidad }) => {
    const item = itemsDelPedido.find((i) => i.id === itemId);
    if (!item) {
      throw new AppError(404, 'ITEM_NO_ENCONTRADO', 'El ítem no existe en este pedido');
    }
    if (aDecimal(cantidad).greaterThan(item.cantidad)) {
      throw new AppError(
        422,
        'DIVISION_INVALIDA',
        `El ítem tiene ${item.cantidad} unidad(es); no se pueden pasar ${cantidad}`,
      );
    }
    return { item, cantidad: aDecimal(cantidad) };
  });

  // 3. Que la original conserve algo.
  const quedaAlgo = itemsDelPedido.some((item) => {
    const movimiento = movimientos.find((m) => m.item.id === item.id);
    return !movimiento || movimiento.cantidad.lessThan(item.cantidad);
  });
  if (!quedaAlgo) {
    throw new AppError(
      422,
      'DIVISION_INVALIDA',
      'La cuenta original debe conservar al menos un producto',
    );
  }
  return { original, itemsDelPedido, movimientos };
}

// ───────────────────────────── Cobrar y anular ─────────────────────────────

/**
 * Cobra el pedido con uno o varios pagos que deben sumar exactamente el total más la
 * propina voluntaria (si el cliente decidió darla).
 *
 * El monto de cada pago es lo que se abona a la cuenta. En efectivo se puede enviar
 * `recibido` (el billete del cliente) para calcular el cambio, que no entra a la caja.
 *
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {{ pagos: DatosPago[], propina?: string, clienteId?: string }} datos
 * @returns {Promise<{ pedido: object, cambio: string,
 *   advertencias: import('../inventario/movimientos.js').AdvertenciaStock[] }>}
 */
export function cobrarPedido(sesion, pedidoId, datos) {
  return conNegocio(sesion.tenantId, (tx) => cobrarEnTransaccion(tx, sesion, pedidoId, datos));
}

/**
 * El cobro de un pedido dentro de una transacción ya abierta. Lo usan el cobro de la caja y la
 * liquidación de un domiciliario, que cobra varios domicilios a la vez.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {{ pagos: DatosPago[], propina?: string, clienteId?: string }} datos
 */
async function cobrarEnTransaccion(
  tx,
  sesion,
  pedidoId,
  { pagos, propina = '0', clienteId, cerradoEn = new Date() },
) {
  // 1. El pedido debe estar abierto y tener ítems.
  const pedido = await buscarPedidoAbierto(tx, pedidoId);
  if (pedido.total.isZero()) {
    throw new AppError(409, 'PEDIDO_VACIO', 'El pedido no tiene productos para cobrar');
  }

  // 2. Un domicilio contra entrega se cobra cuando el domiciliario trae el dinero.
  if (pedido.tipo === 'domicilio') await exigirQueSePuedaCobrarElDomicilio(tx, pedidoId);

  // 3. En un supermercado (SuperZenda) no hay propina. En un restaurante, la propina no puede
  //    ser mayor que el total: protege de errores de digitación (por ejemplo un cero de más).
  const tipo = await tipoDelNegocio(tx, sesion.tenantId);
  if (tipo === 'supermercado' && aDecimal(propina).greaterThan(0)) {
    throw new AppError(422, 'PROPINA_NO_APLICA', 'En SuperZenda no hay propina');
  }
  if (aDecimal(propina).greaterThan(pedido.total)) {
    throw new AppError(
      422,
      'PROPINA_EXCEDE_TOTAL',
      `La propina (${aDecimal(propina).toFixed(2)}) no puede ser mayor que el total del pedido (${pedido.total.toFixed(2)})`,
    );
  }

  // 4. Los pagos deben sumar exactamente el total más la propina (ni más ni menos).
  const aPagar = pedido.total.plus(propina);
  const sumaPagos = sumar(pagos.map((pago) => pago.monto));
  if (!sumaPagos.equals(aPagar)) {
    throw new AppError(
      422,
      'PAGO_NO_CUADRA',
      `Los pagos suman ${sumaPagos.toFixed(2)} y deben sumar ${aPagar.toFixed(2)} ` +
        `(total ${pedido.total.toFixed(2)} + propina ${aDecimal(propina).toFixed(2)})`,
    );
  }

  // 5. Si se factura a nombre de un cliente, el plan debe traer clientes y el cliente debe ser
  //    del negocio.
  if (clienteId) {
    await exigirQueTengaModulo(tx, sesion.tenantId, 'clientes');
    const cliente = await tx.cliente.findUnique({ where: { id: clienteId } });
    if (!cliente) throw new AppError(404, 'CLIENTE_NO_ENCONTRADO', 'El cliente no existe');
  }

  // 5b. Puntos por compra (SuperZenda): se descuentan los usados para pagar y se suman los
  //     que gana con esta venta.
  const puntos = await puntosDeLaVenta(tx, sesion, { tipo, clienteId, pedidoId, pagos });

  // 6. Marcar como pagado. La condición de estado evita cobrar dos veces si llegan
  //    dos peticiones juntas.
  const actualizados = await tx.pedido.updateMany({
    where: { id: pedidoId, estado: { in: [...ESTADOS_ABIERTOS] } },
    data: { estado: 'pagado', cerradoEn, clienteId, propina },
  });
  if (actualizados.count !== 1) throw errorPedidoCerrado();
  // En un supermercado lo vendido sale con el cliente al pagar: no hay cocina que lo prepare.
  if (tipo === 'supermercado') {
    await tx.itemPedido.updateMany({
      where: { pedidoId, estadoCocina: { not: 'entregado' } },
      data: { estadoCocina: 'entregado' },
    });
  }

  // 7. Registrar los pagos, con lo que entregó el cliente en efectivo (para el recibo).
  await tx.pago.createMany({
    data: pagos.map(({ metodo, monto, referencia, recibido }) => ({
      tenantId: sesion.tenantId,
      pedidoId,
      metodo,
      monto,
      referencia,
      recibido,
    })),
  });

  // 8. Descontar del inventario los productos que lo controlan. Se descuenta aunque el plan no
  //    traiga inventario (así está al día si se vuelve a encender), pero sin él no se avisa del
  //    stock bajo: el negocio no tiene dónde verlo ni reponerlo.
  const descuento = await descontarInventarioPorVenta(
    tx,
    sesion.tenantId,
    pedidoId,
    sesion.usuarioId,
  );
  const advertencias =
    descuento.length > 0 && (await tieneModulo(tx, sesion.tenantId, 'inventario')) ? descuento : [];

  // 9. Actualizar la mesa: queda libre si ya no tiene nada en curso (ver actualizarEstadoMesa).
  //    Si se cobró sin pasar por la cocina, sigue ocupada mientras la caja decide si lo envía a
  //    la cocina o si no va a cocina (POST /pedidos/:id/entregar); ahí se actualiza.
  if (pedido.mesaId && !(await faltaDecidirCocina(tx, pedido))) {
    await actualizarEstadoMesa(tx, pedido.mesaId);
  }

  // 10. Si el negocio no factura electrónicamente, su recibo de venta con número consecutivo.
  await emitirReciboSiNoFactura(tx, sesion.tenantId, pedidoId);

  // 11. Cambio a devolver: lo recibido en efectivo menos lo abonado en efectivo.
  const cambio = sumar(
    pagos
      .filter((pago) => pago.recibido !== undefined)
      .map((pago) => aDecimal(/** @type {string} */ (pago.recibido)).minus(pago.monto)),
  );

  return {
    pedido: await cargarPedido(tx, pedidoId, sesion),
    cambio: cambio.toFixed(2),
    advertencias,
    puntos,
  };
}

// ───────────────────────────── Venta rápida (SuperZenda) ─────────────────────────────

/**
 * Vende y cobra de una vez: la caja rápida de SuperZenda. Mientras se escanea, la venta vive en
 * la caja (responde al instante); al cobrar llega completa. Se guarda como un pedido de
 * mostrador ya pagado, así la caja, el arqueo, el recibo y los reportes la cuentan como
 * cualquier otra venta. No pasa por la cocina.
 *
 * Si la venta ya había llegado (mismo `uuidOffline`: la caja reintentó porque se cayó la
 * señal), se devuelve la misma sin cobrar otra vez.
 *
 * Una venta hecha sin internet llega después con `vendidaEn`: cuenta en esa hora y queda
 * marcada como sin conexión. Va al turno abierto de la caja, como cualquier otra.
 *
 * @param {DatosSesion} sesion
 * @param {{ uuidOffline: string, cajaId: string,
 *   items: { productoId: string, cantidad: string }[], totalEsperado: string,
 *   pagos: DatosPago[], clienteId?: string, vendidaEn?: string }} datos
 * @returns {Promise<{ pedido: object, cambio: string, repetida: boolean,
 *   advertencias: import('../inventario/movimientos.js').AdvertenciaStock[] }>}
 * @throws {AppError} 409 CAJA_CERRADA o TOTAL_CAMBIO; 403 CAJA_DE_OTRA_PERSONA; 422 si un
 *   producto no se puede vender o los pagos no cuadran (ver cobrarEnTransaccion).
 */
export async function venderEnUnPaso(sesion, datos) {
  const { uuidOffline, cajaId, items, totalEsperado, pagos, clienteId, vendidaEn } = datos;
  const horaDeLaVenta = vendidaEn ? new Date(vendidaEn) : new Date();
  try {
    return await conNegocio(
      sesion.tenantId,
      async (tx) => {
        // 1. Idempotencia: si la venta ya llegó, se devuelve tal cual.
        const existente = await buscarPorUuidOffline(tx, sesion.tenantId, uuidOffline, sesion);
        if (existente) return ventaRepetida(existente);

        // 2. La caja de este equipo debe estar abierta, y si es un cajero, por él: toda venta
        //    pertenece al turno de una caja.
        const turno = await buscarTurnoAbierto(tx, sesion, cajaId);
        if (!turno) throw new AppError(409, 'CAJA_CERRADA', 'Abra la caja antes de vender');
        exigirQuePuedaUsarElTurno(sesion, turno);

        // 3. Crear la venta con todos sus productos.
        const pedido = await tx.pedido.create({
          data: {
            tenantId: sesion.tenantId,
            turnoId: turno.id,
            meseroId: sesion.usuarioId,
            uuidOffline,
            tipo: 'mostrador',
            numero: await siguienteNumeroDelDia(tx, sesion.tenantId),
            abiertoEn: horaDeLaVenta,
            sinConexion: Boolean(vendidaEn),
          },
        });
        await agregarItemsDeLaVenta(tx, sesion.tenantId, pedido.id, items);

        // 4. El total debe ser el que vio el cliente en la caja. Si un precio cambió mientras
        //    se vendía, no se cobra otro valor sin avisar: la caja actualiza los precios.
        const { total } = await tx.pedido.findUniqueOrThrow({
          where: { id: pedido.id },
          select: { total: true },
        });
        if (!total.equals(aDecimal(totalEsperado))) {
          throw new AppError(
            409,
            'TOTAL_CAMBIO',
            `Cambió el precio de algún producto: el total ahora es ${formatearPesos(total)}. ` +
              'Revisa la venta y cobra de nuevo',
          );
        }

        // 5. Cobrar.
        const cobro = await cobrarEnTransaccion(tx, sesion, pedido.id, {
          pagos,
          clienteId,
          cerradoEn: horaDeLaVenta,
        });
        return { ...cobro, repetida: false };
      },
      // Una compra grande trae cientos de productos.
      { timeout: 30_000 },
    );
  } catch (error) {
    // Dos envíos simultáneos de la misma venta: el índice único frena al segundo.
    if (esViolacionDeUnicidad(error)) {
      const existente = await conNegocio(sesion.tenantId, (tx) =>
        buscarPorUuidOffline(tx, sesion.tenantId, uuidOffline, sesion),
      );
      if (existente) return ventaRepetida(existente);
    }
    throw error;
  }
}

/**
 * Respuesta de una venta que ya había llegado: la misma, con el cambio que se dio.
 * @param {any} pedido
 */
function ventaRepetida(pedido) {
  /** @type {{ monto: Prisma.Decimal, recibido: Prisma.Decimal | null }[]} */
  const pagos = pedido.pagos ?? [];
  const cambio = sumar(
    pagos
      .filter((pago) => pago.recibido !== null)
      .map((pago) => aDecimal(pago.recibido ?? 0).minus(pago.monto)),
  );
  return { pedido, cambio: cambio.toFixed(2), advertencias: [], repetida: true };
}

/**
 * Anula un pedido. Es una acción sensible: exige motivo y queda en la auditoría.
 * Un pedido cobrado solo se puede anular mientras su turno de caja siga abierto,
 * para no alterar un arqueo ya cerrado.
 *
 * Quién anula: el supervisor, el administrador y el dueño, ellos mismos. En un supermercado
 * (SuperZenda) también el cajero, con la autorización de uno de ellos con su PIN, como al
 * cancelar una venta en la caja. Quién autorizó queda en la auditoría.
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {{ motivo: string, supervisorId?: string, pin?: string }} datos
 * @throws {AppError} 404 PEDIDO_NO_ENCONTRADO o AUTORIZADOR_NO_ENCONTRADO; 409 PEDIDO_ANULADO,
 *   TURNO_CERRADO o VENTA_CON_DEVOLUCIONES; 403 SIN_PERMISO; 422 PIN_REQUERIDO o PIN_INCORRECTO;
 *   423 PIN_BLOQUEADO.
 */
export async function anularPedido(sesion, pedidoId, { motivo, supervisorId, pin }) {
  // Los errores del PIN se devuelven en vez de lanzarse dentro de la transacción: así se guarda
  // el intento fallido (lanzar dentro desharía ese cambio).
  const resultado = await conNegocio(sesion.tenantId, async (tx) => {
    // 1. Buscar el pedido con su turno. Si no se puede anular, no se gasta un intento del PIN.
    const pedido = await tx.pedido.findUnique({
      where: { id: pedidoId },
      include: { turno: true },
    });
    if (!pedido) throw errorPedidoNoEncontrado();
    if (pedido.estado === 'anulado') {
      throw new AppError(409, 'PEDIDO_ANULADO', 'El pedido ya está anulado');
    }
    if (pedido.estado === 'pagado' && pedido.turno.cerradoEn) {
      throw new AppError(
        409,
        'TURNO_CERRADO',
        'El pedido se cobró en un turno de caja ya cerrado; no se puede anular',
      );
    }
    // Una venta con devoluciones ya devolvió parte del dinero y del inventario: anularla los
    // devolvería otra vez. Lo que queda se devuelve como otra devolución (SuperZenda).
    if (await tx.devolucion.count({ where: { pedidoId } })) {
      throw new AppError(
        409,
        'VENTA_CON_DEVOLUCIONES',
        'Esta venta ya tiene devoluciones: devuelve el resto de productos en vez de anularla',
      );
    }

    // 2. Quién autoriza: quien anula, si puede; si es un cajero, el elegido con su PIN.
    const quien = await quienAutorizaLaAnulacion(tx, sesion, { supervisorId, pin });
    if ('error' in quien) return quien;

    // 3. Anular. La condición de estado evita anular dos veces.
    const actualizados = await tx.pedido.updateMany({
      where: { id: pedidoId, estado: { not: 'anulado' } },
      data: { estado: 'anulado', cerradoEn: pedido.cerradoEn ?? new Date() },
    });
    if (actualizados.count !== 1) {
      throw new AppError(409, 'PEDIDO_ANULADO', 'El pedido ya está anulado');
    }

    // 4. Actualizar la mesa: el pedido anulado ya no la ocupa (ni sus platos, si se cobró).
    if (pedido.mesaId) await actualizarEstadoMesa(tx, pedido.mesaId);

    // 5. Si estaba cobrado, devolver al inventario lo que se descontó y deshacer los puntos de
    //    la venta (se devuelven los usados y se quitan los ganados).
    if (pedido.estado === 'pagado') {
      await devolverInventarioPorAnulacion(tx, sesion.tenantId, pedidoId, sesion.usuarioId);
      await revertirPuntosDeLaVenta(tx, sesion, pedidoId);
    }

    // 6. Auditoría. Si autorizó otra persona (un cajero que pidió el PIN), queda quién fue.
    const autorizoOtro = quien.usuario.id !== sesion.usuarioId;
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.ANULAR_VENTA,
      entidad: 'pedidos',
      entidadId: pedidoId,
      detalle: {
        motivo,
        estadoAnterior: pedido.estado,
        total: pedido.total.toFixed(2),
        ...(autorizoOtro ? { autorizadoPor: quien.usuario } : {}),
      },
    });

    return { pedido: await cargarPedido(tx, pedidoId, sesion) };
  });

  if ('error' in resultado) throw resultado.error;
  return resultado.pedido;
}

/**
 * Quién autoriza una anulación. El cajero solo anula en un supermercado y con el PIN de quien
 * autoriza: un restaurante no tiene supervisores ni PIN, y allí anulan el administrador y el
 * dueño. Devuelve el error del PIN en vez de lanzarlo (ver anularPedido).
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {{ supervisorId?: string, pin?: string }} credenciales
 */
async function quienAutorizaLaAnulacion(tx, sesion, credenciales) {
  if (sesion.rol === 'cajero' && (await tipoDelNegocio(tx, sesion.tenantId)) !== 'supermercado') {
    throw new AppError(403, 'SIN_PERMISO', 'No tiene permiso para esta acción');
  }
  return quienAutoriza(tx, sesion, credenciales);
}

// ───────────────────────────── Domicilios ─────────────────────────────

/**
 * @typedef {object} DatosActualizarDomicilio
 * @property {string} [nombreCliente]
 * @property {string} [telefono]
 * @property {string} [direccion]
 * @property {string | null} [indicaciones] null lo borra.
 * @property {'anticipado' | 'contra_entrega'} [formaPago] Solo antes de que salga.
 * @property {string | null} [pagaCon] null lo borra.
 * @property {string | null} [ubicacionUrl] null lo borra.
 * @property {string} [valorDomicilio]
 */

/**
 * Corrige los datos de un domicilio: a quién y a dónde se lleva, con cuánto paga y su valor
 * (se ajusta si es lejos). El valor cambia el total, por eso solo se puede mientras el pedido
 * no se haya cobrado.
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {DatosActualizarDomicilio} datos
 * @throws {AppError} 409 si no es domicilio, si ya se entregó o si se cambia el valor de uno cobrado.
 */
export function actualizarDomicilio(
  sesion,
  pedidoId,
  { nombreCliente, valorDomicilio, ...entrega },
) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const pedido = await buscarDomicilioPendiente(tx, pedidoId);
    const actual = /** @type {NonNullable<typeof pedido.entrega>} */ (pedido.entrega);

    // 0. La forma de pago se puede cambiar solo antes de que salga: decide si se cobra antes
    //    o al entregar. Un domicilio ya cobrado no puede pasar a contra entrega.
    if (entrega.formaPago !== undefined && entrega.formaPago !== actual.formaPago) {
      if (actual.despachadoEn) {
        throw new AppError(
          409,
          'DOMICILIO_DESPACHADO',
          'El domicilio ya salió: su forma de pago no se puede cambiar',
        );
      }
      if (entrega.formaPago === 'contra_entrega' && pedido.estado === 'pagado') {
        throw new AppError(
          409,
          'DOMICILIO_YA_PAGADO',
          'Este domicilio ya se cobró: no puede pasar a contra entrega',
        );
      }
    }
    // "Paga con" (el cambio que lleva el domiciliario) solo existe contra entrega.
    const formaFinal = entrega.formaPago ?? actual.formaPago;
    if (formaFinal === 'anticipado') {
      if (entrega.pagaCon) {
        throw new AppError(
          422,
          'PAGA_CON_SOLO_CONTRA_ENTREGA',
          '"Paga con" solo aplica a los domicilios contra entrega',
        );
      }
      if (actual.pagaCon !== null) entrega.pagaCon = null;
    }

    // 1. El valor del domicilio cambia el total: solo antes de cobrar.
    if (valorDomicilio !== undefined) {
      if (!ESTADOS_ABIERTOS.some((estado) => estado === pedido.estado)) throw errorPedidoCerrado();
      await tx.pedido.update({ where: { id: pedidoId }, data: { valorDomicilio } });
      await recalcularTotales(tx, pedidoId);
    }

    // 2. El nombre y los datos de entrega se pueden corregir hasta que se entregue.
    if (nombreCliente !== undefined) {
      await tx.pedido.update({ where: { id: pedidoId }, data: { nombreCliente } });
    }
    if (Object.keys(entrega).length > 0) {
      await tx.entregaDomicilio.update({ where: { pedidoId }, data: entrega });
    }

    return cargarPedido(tx, pedidoId, sesion);
  });
}

/**
 * Despacha un domicilio: sale del local con un domiciliario. Solo cuando la cocina lo tiene
 * listo: enviado a cocina y sin platos pendientes ni en preparación. Al salir, sus platos
 * quedan "entregado" y la comanda sale del tablero.
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @param {{ domiciliarioId: string }} datos
 * @throws {AppError} 404 si el domiciliario no existe; 409 si ya salió, si no tiene productos,
 *   si no se ha enviado a cocina, si la cocina no lo tiene listo o si el domiciliario está
 *   inactivo.
 */
export function despacharDomicilio(sesion, pedidoId, { domiciliarioId }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Un domicilio sin entregar, que no haya salido y con algo para llevar.
    const pedido = await buscarDomicilioPendiente(tx, pedidoId);
    if (pedido.entrega?.despachadoEn) {
      throw new AppError(409, 'DOMICILIO_DESPACHADO', 'Este domicilio ya salió');
    }
    const platos = await tx.itemPedido.findMany({
      where: { pedidoId },
      select: { estadoCocina: true },
    });
    if (platos.length === 0) {
      throw new AppError(409, 'PEDIDO_VACIO', 'El domicilio no tiene productos');
    }

    // 2. Solo sale cuando la cocina lo tiene listo.
    if (!pedido.enviadoACocinaEn) {
      throw new AppError(
        409,
        'DOMICILIO_SIN_ENVIAR',
        'Envíe el domicilio a cocina antes de despacharlo',
      );
    }
    const enPreparacion = platos.some(
      (plato) => plato.estadoCocina === 'pendiente' || plato.estadoCocina === 'preparando',
    );
    if (enPreparacion) {
      throw new AppError(
        409,
        'DOMICILIO_EN_PREPARACION',
        'La cocina todavía no tiene listo este domicilio',
      );
    }

    // 3. El de pago anticipado solo sale pagado: el domiciliario no cobra nada.
    if (pedido.entrega?.formaPago === 'anticipado' && pedido.estado !== 'pagado') {
      throw new AppError(
        409,
        'DOMICILIO_SIN_PAGAR',
        'Este domicilio es de pago anticipado: cóbrelo antes de despacharlo',
      );
    }

    // 4. El domiciliario debe ser del negocio (RLS) y estar activo.
    const domiciliario = await tx.domiciliario.findUnique({ where: { id: domiciliarioId } });
    if (!domiciliario) {
      throw new AppError(404, 'DOMICILIARIO_NO_ENCONTRADO', 'El domiciliario no existe');
    }
    if (!domiciliario.activo) {
      throw new AppError(409, 'DOMICILIARIO_INACTIVO', 'El domiciliario está inactivo');
    }

    // 5. Sale de la cocina y queda registrado quién lo lleva y a qué hora salió.
    await tx.itemPedido.updateMany({
      where: { pedidoId, estadoCocina: { not: 'entregado' } },
      data: { estadoCocina: 'entregado' },
    });
    await tx.entregaDomicilio.update({
      where: { pedidoId },
      data: { domiciliarioId, despachadoEn: new Date() },
    });

    return cargarPedido(tx, pedidoId, sesion);
  });
}

/**
 * Marca como entregado un pedido:
 * - Domicilio: el cliente lo recibió (debe haber salido antes con un domiciliario). Lo marca la
 *   caja o el domiciliario que lo lleva. Si es contra entrega y aún no se cobró, queda "por
 *   liquidar" hasta que la caja reciba el dinero (ver liquidarDomiciliario).
 * - Mostrador: el cliente lo recogió; lo que quedara en la cocina sale con él.
 * - Mesa: solo uno cobrado que no pasó por la cocina ("No va a cocina": por ejemplo, unas
 *   gaseosas). Se entrega todo y la mesa queda libre. Lo que sí va a la cocina no: ahí el
 *   mesero marca cada plato como entregado.
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @throws {AppError} 404 si un domiciliario intenta entregar un pedido que no lleva él; 409 si
 *   es de mesa y no se ha cobrado o ya fue a la cocina, si está anulado o si el domicilio no
 *   ha salido.
 */
export function entregarPedido(sesion, pedidoId) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const pedido = await tx.pedido.findUnique({
      where: { id: pedidoId },
      include: { entrega: DETALLE_ENTREGA },
    });
    if (!pedido) throw errorPedidoNoEncontrado();
    // El domiciliario solo entrega los domicilios que lleva él.
    if (sesion.rol === 'domiciliario' && !esSuEntrega(pedido, sesion)) {
      throw errorPedidoNoEncontrado();
    }
    if (pedido.estado === 'anulado') {
      throw new AppError(409, 'PEDIDO_ANULADO', 'El pedido está anulado');
    }

    if (pedido.tipo === 'mesa' && (pedido.estado !== 'pagado' || pedido.enviadoACocinaEn)) {
      throw new AppError(
        409,
        'ENTREGA_EN_MESA',
        'En una mesa, el mesero marca cada plato como entregado',
      );
    }

    if (pedido.tipo === 'domicilio') {
      if (pedido.entrega?.entregadoEn) {
        throw new AppError(409, 'DOMICILIO_ENTREGADO', 'Este domicilio ya se entregó');
      }
      if (!pedido.entrega?.despachadoEn) {
        throw new AppError(
          409,
          'DOMICILIO_SIN_DESPACHAR',
          'Despache el domicilio antes de marcarlo como entregado',
        );
      }
      await tx.entregaDomicilio.update({ where: { pedidoId }, data: { entregadoEn: new Date() } });
    } else {
      // Mostrador, o mesa cobrada sin cocina: lo que quedara por entregar sale con el cliente.
      await tx.itemPedido.updateMany({
        where: { pedidoId, estadoCocina: { not: 'entregado' } },
        data: { estadoCocina: 'entregado' },
      });
      // La mesa ya no espera nada de este pedido: queda libre si no tiene otra cuenta en curso.
      if (pedido.mesaId) await actualizarEstadoMesa(tx, pedido.mesaId);
    }

    return cargarPedido(tx, pedidoId, sesion);
  });
}

/**
 * Liquida a un domiciliario: la caja recibe el dinero que cobró en sus domicilios contra
 * entrega y cada uno queda cobrado (con su recibo, si el negocio no factura). Todo o nada: si
 * un domicilio no se puede liquidar, no se cobra ninguno.
 * @param {DatosSesion} sesion
 * @param {string} domiciliarioId
 * @param {{ pedidos: { pedidoId: string, metodo: MetodoPago, referencia?: string }[] }} datos
 *   El método con que pagó cada cliente: en efectivo trae el billete; por transferencia, no.
 * @returns {Promise<{ pedidos: object[], total: string }>}
 * @throws {AppError} 404 si el domiciliario no existe o un domicilio no es suyo; 409 si un
 *   domicilio no está por liquidar.
 */
export function liquidarDomiciliario(sesion, domiciliarioId, { pedidos }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. El domiciliario debe ser del negocio.
    const domiciliario = await tx.domiciliario.findUnique({ where: { id: domiciliarioId } });
    if (!domiciliario) {
      throw new AppError(404, 'DOMICILIARIO_NO_ENCONTRADO', 'El domiciliario no existe');
    }

    const liquidados = [];
    for (const { pedidoId, metodo, referencia } of pedidos) {
      // 2. Cada uno: un domicilio contra entrega de este domiciliario, entregado y sin cobrar.
      const pedido = await tx.pedido.findUnique({
        where: { id: pedidoId },
        include: { entrega: true },
      });
      if (!pedido || pedido.entrega?.domiciliarioId !== domiciliarioId) {
        throw new AppError(
          404,
          'NO_ENCONTRADO',
          'Uno de los domicilios no existe o no es de este domiciliario',
        );
      }
      exigirQueEstePorLiquidar(pedido);

      // 3. Se cobra el total con el método con que pagó el cliente. En efectivo, el billete
      //    que entregó (paga con) queda como lo recibido, para el cambio en el recibo.
      const pagaCon = pedido.entrega.pagaCon;
      const recibido =
        metodo === 'efectivo' && pagaCon && pagaCon.greaterThanOrEqualTo(pedido.total)
          ? pagaCon.toFixed(2)
          : undefined;
      const { pedido: cobrado } = await cobrarEnTransaccion(tx, sesion, pedidoId, {
        pagos: [{ metodo, monto: pedido.total.toFixed(2), referencia, recibido }],
      });
      liquidados.push({ cobrado, numero: pedido.numero, total: pedido.total });
    }

    // 4. Queda en la auditoría: es dinero que pasa de la calle a la caja.
    const total = sumar(liquidados.map((liquidado) => liquidado.total));
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.LIQUIDAR_DOMICILIARIO,
      entidad: 'domiciliarios',
      entidadId: domiciliarioId,
      detalle: {
        domiciliario: domiciliario.nombre,
        pedidos: liquidados.map((liquidado) => liquidado.numero),
        total: total.toFixed(2),
      },
    });

    return { pedidos: liquidados.map((liquidado) => liquidado.cobrado), total: total.toFixed(2) };
  });
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * Agrega ítems a un pedido: valida cada producto y sus opciones, copia el precio y el impuesto
 * del momento y al final recalcula los totales.
 *
 * El precio del ítem es el del plato más el de sus opciones (por ejemplo, la hamburguesa más
 * el queso adicional). Cada opción guarda su propio impuesto (ver recalcularTotales).
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @param {string} pedidoId
 * @param {DatosItem[]} items
 */
async function agregarItems(tx, tenantId, pedidoId, items) {
  if (items.length === 0) return;

  const negocio = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });

  for (const {
    productoId,
    cantidad,
    notas,
    opciones: idsOpciones = [],
    claveIdempotencia,
  } of items) {
    // 1. El producto debe ser del negocio y estar activo.
    const producto = await tx.producto.findUnique({
      where: { id: productoId },
      include: { grupos: GRUPOS_DEL_PRODUCTO },
    });
    if (!producto) {
      throw new AppError(404, 'PRODUCTO_NO_ENCONTRADO', 'El producto no existe');
    }
    if (!producto.activo) {
      throw new AppError(
        422,
        'PRODUCTO_INACTIVO',
        `"${producto.nombre}" no está disponible en el menú`,
      );
    }

    // 2. Las opciones elegidas deben ser del producto y cumplir cada grupo (el término es
    //    obligatorio, máximo una salsa...).
    const elegidas = revisarOpcionesElegidas(
      producto.nombre,
      gruposParaPedir(producto.grupos),
      idsOpciones,
    );

    // 3. Copiar precio, impuesto, costo y opciones: si mañana cambia el menú, esta venta no se
    //    altera. El costo es el del momento, para el margen.
    const precioUnitario = aDecimal(producto.precio).plus(
      sumar(elegidas.map(({ opcion }) => opcion.precioExtra)),
    );
    await tx.itemPedido.create({
      data: {
        tenantId,
        pedidoId,
        productoId,
        cantidad,
        notas,
        claveIdempotencia,
        precioUnitario,
        tasaImpuesto: obtenerTasaImpuesto(negocio.regimenImpuesto, producto.tipoImpuesto),
        costoUnitario: producto.costo,
        opciones: {
          create: elegidas.map(({ grupo, opcion }, orden) => ({
            tenantId,
            opcionId: opcion.id,
            grupo: grupo.nombre,
            nombre: opcion.nombre,
            precioExtra: opcion.precioExtra,
            tasaImpuesto: obtenerTasaImpuesto(negocio.regimenImpuesto, opcion.tipoImpuesto),
            orden,
          })),
        },
      },
    });
  }

  await recalcularTotales(tx, pedidoId);
}

/**
 * Agrega los productos de una venta rápida de una sola vez (pueden ser cientos). En un
 * supermercado no hay opciones ni notas para la cocina. Cada producto debe existir y estar
 * activo, y lo que se vende por unidades no lleva decimales (lo pesado sí: 1,250 kg).
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @param {string} pedidoId
 * @param {{ productoId: string, cantidad: string }[]} items
 */
async function agregarItemsDeLaVenta(tx, tenantId, pedidoId, items) {
  // 1. Traer los productos de la venta en una sola consulta.
  const { regimenImpuesto, tipoNegocio } = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { regimenImpuesto: true, tipoNegocio: true },
  });
  const ids = [...new Set(items.map((item) => item.productoId))];
  const productos = await tx.producto.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      nombre: true,
      activo: true,
      precio: true,
      tipoImpuesto: true,
      unidad: true,
      costo: true,
    },
  });
  const porId = new Map(productos.map((producto) => [producto.id, producto]));

  // 2. Revisar cada línea y copiar el precio, el impuesto y el costo del momento. Cada línea
  //    lleva su hora con un milisegundo de diferencia: así el recibo sale en el orden en que se
  //    escaneó.
  const inicio = Date.now();
  const filas = items.map(({ productoId, cantidad }, indice) => {
    const producto = porId.get(productoId);
    if (!producto) throw new AppError(404, 'PRODUCTO_NO_ENCONTRADO', 'El producto no existe');
    if (!producto.activo) {
      throw new AppError(422, 'PRODUCTO_INACTIVO', `"${producto.nombre}" ya no está a la venta`);
    }
    if (producto.unidad === 'unidad' && !aDecimal(cantidad).isInteger()) {
      throw new AppError(
        422,
        'CANTIDAD_INVALIDA',
        `"${producto.nombre}" se vende por unidades: la cantidad no lleva decimales`,
      );
    }
    return {
      tenantId,
      pedidoId,
      productoId,
      cantidad,
      precioUnitario: producto.precio,
      tasaImpuesto: obtenerTasaImpuesto(regimenImpuesto, producto.tipoImpuesto),
      costoUnitario: producto.costo,
      creadoEn: new Date(inicio + indice),
    };
  });

  // 3. Las promociones de hoy (SuperZenda, con el módulo): cada producto con la que más le
  //    descuenta (ver promociones.service.js).
  if (tipoNegocio === 'supermercado' && (await tieneModulo(tx, tenantId, 'promociones'))) {
    await aplicarPromociones(tx, filas, porId);
  }

  // 4. Guardarlas todas juntas y calcular los totales.
  await tx.itemPedido.createMany({ data: filas });
  await recalcularTotales(tx, pedidoId);
}

/**
 * Líneas de impuesto de un ítem: el plato con su impuesto y cada opción con precio con el
 * suyo (por ejemplo, la hamburguesa con INC y una adición que el negocio marcó sin impuesto).
 * El precio del plato es el del ítem menos lo que suman sus opciones.
 * ⚠️ Pendiente de validar con un contador: cómo van las adiciones y los descuentos de las
 * promociones en la factura electrónica.
 * @param {{ precioUnitario: Prisma.Decimal, cantidad: Prisma.Decimal, tasaImpuesto: Prisma.Decimal,
 *   descuento?: Prisma.Decimal, opciones: { precioExtra: Prisma.Decimal, tasaImpuesto: Prisma.Decimal }[] }} item
 */
function lineasDelItem(item) {
  // 1. Las partes del ítem, cada una con su impuesto: el plato y cada opción con precio.
  const conPrecio = item.opciones.filter((opcion) => opcion.precioExtra.greaterThan(0));
  const precioDelPlato = aDecimal(item.precioUnitario).minus(
    sumar(conPrecio.map((opcion) => opcion.precioExtra)),
  );
  const partes = [
    { precio: precioDelPlato, tasaImpuesto: item.tasaImpuesto },
    ...conPrecio.map((opcion) => ({
      precio: aDecimal(opcion.precioExtra),
      tasaImpuesto: opcion.tasaImpuesto,
    })),
  ];

  // 2. Sin promoción: cada parte por la cantidad, con el precio del menú.
  const descuento = aDecimal(item.descuento ?? 0);
  if (!descuento.greaterThan(0)) {
    return partes.map((parte) =>
      calcularLinea({
        precioConImpuesto: parte.precio,
        cantidad: item.cantidad,
        tasaImpuesto: parte.tasaImpuesto,
      }),
    );
  }

  // 3. Con promoción: el descuento se reparte entre las partes según lo que vale cada una, y cada
  //    parte vale lo que paga el cliente por ella (de ahí salen su base y su impuesto). Lo que
  //    sobre o falte por redondear los centavos lo absorbe la parte que más vale.
  const valores = partes.map((parte) => parte.precio.times(item.cantidad));
  const total = sumar(valores);
  const mayor = valores.reduce(
    (elegida, valor, i) => (valor.greaterThan(valores[elegida]) ? i : elegida),
    0,
  );
  const suyas = valores.map((valor) => redondearMonto(descuento.times(valor).dividedBy(total)));
  suyas[mayor] = suyas[mayor].plus(descuento.minus(sumar(suyas)));
  return partes.map((parte, i) =>
    calcularLinea({
      precioConImpuesto: valores[i].minus(suyas[i]),
      cantidad: 1,
      tasaImpuesto: parte.tasaImpuesto,
    }),
  );
}

/**
 * Recalcula subtotal, impuestos, ajuste por redondeo y total a partir de los ítems
 * (ver calculoImpuestos.js). La base de datos verifica que los totales cuadren.
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 */
async function recalcularTotales(tx, pedidoId) {
  const { valorDomicilio, estado, tenantId } = await tx.pedido.findUniqueOrThrow({
    where: { id: pedidoId },
    select: { valorDomicilio: true, estado: true, tenantId: true },
  });
  // En un restaurante, mientras no se cobre, las promociones se calculan con todos sus platos
  // (un 2x1 vale entre rondas y en cada cuenta dividida). En SuperZenda las aplica la caja.
  const sinCobrar = ESTADOS_ABIERTOS.some((abierto) => abierto === estado);
  if (sinCobrar && (await tipoDelNegocio(tx, tenantId)) === 'restaurante') {
    await aplicarPromocionesAlPedido(tx, pedidoId, {
      conModulo: await tieneModulo(tx, tenantId, 'promociones'),
    });
  }
  const items = await tx.itemPedido.findMany({ where: { pedidoId }, include: { opciones: true } });
  const lineas = items.flatMap(lineasDelItem);
  // El domicilio suma como una línea más, por ahora sin impuesto: el contador debe confirmar
  // cuál lleva. Así subtotal + impuestos + ajuste sigue dando el total.
  if (valorDomicilio.greaterThan(0)) {
    lineas.push(calcularLinea({ precioConImpuesto: valorDomicilio, cantidad: 1, tasaImpuesto: 0 }));
  }
  const totales = calcularTotalesPedido(lineas);

  await tx.pedido.update({
    where: { id: pedidoId },
    data: {
      subtotal: totales.subtotal,
      impuestos: totales.impuestos,
      ajusteRedondeo: totales.ajusteRedondeo,
      total: totales.total,
    },
  });
}

/**
 * Marca la mesa como ocupada. Una mesa solo puede tener un pedido abierto a la vez.
 * @param {TransaccionPrisma} tx
 * @param {string} mesaId
 */
async function ocuparMesa(tx, mesaId) {
  const mesa = await tx.mesa.findUnique({ where: { id: mesaId } });
  if (!mesa) throw new AppError(404, 'MESA_NO_ENCONTRADA', 'La mesa no existe');

  const pedidoAbierto = await tx.pedido.findFirst({
    where: { mesaId, estado: { in: [...ESTADOS_ABIERTOS] } },
  });
  if (pedidoAbierto) {
    throw new AppError(409, 'MESA_OCUPADA', `La ${mesa.nombre} ya tiene un pedido abierto`);
  }

  await tx.mesa.update({ where: { id: mesaId }, data: { estado: 'ocupada' } });
}

/**
 * Deja la mesa ocupada o libre según lo que tenga en curso. Sigue ocupada mientras tenga:
 * - un pedido sin cobrar, o
 * - uno cobrado con platos de la cocina por entregar: el cliente pagó antes de que salieran y
 *   sigue en la mesa esperándolos. Cuenta como en la cocina (filtroComandasDeCocina), con el
 *   límite de horas: así unos platos que nadie marcó como entregados no la dejan ocupada
 *   para siempre.
 * @param {TransaccionPrisma} tx
 * @param {string} mesaId
 */
async function actualizarEstadoMesa(tx, mesaId) {
  const enCurso = await tx.pedido.count({
    where: {
      mesaId,
      OR: [
        { estado: { in: [...ESTADOS_ABIERTOS] } },
        {
          estado: /** @type {const} */ ('pagado'),
          cerradoEn: { gte: inicioDeCobradosEnCocina() },
          enviadoACocinaEn: { not: null },
          items: { some: { estadoCocina: { not: /** @type {const} */ ('entregado') } } },
        },
      ],
    },
  });
  const estado = enCurso > 0 ? /** @type {const} */ ('ocupada') : /** @type {const} */ ('libre');
  await tx.mesa.update({ where: { id: mesaId }, data: { estado } });
}

/**
 * Se cobró sin pasar por la cocina y tiene platos sin entregar: falta que la caja decida si lo
 * envía a la cocina o si no va a cocina (por ejemplo, unas gaseosas). Mientras tanto, su mesa
 * sigue ocupada.
 * @param {TransaccionPrisma} tx
 * @param {{ id: string, enviadoACocinaEn: Date | null }} pedido
 */
async function faltaDecidirCocina(tx, pedido) {
  if (pedido.enviadoACocinaEn) return false;
  const porEntregar = await tx.itemPedido.count({
    where: { pedidoId: pedido.id, estadoCocina: { not: 'entregado' } },
  });
  return porEntregar > 0;
}

/** Desde cuándo un pedido cobrado sigue en la cocina (y ocupando su mesa). */
function inicioDeCobradosEnCocina() {
  return new Date(Date.now() - HORAS_COBRADO_EN_COCINA * 60 * 60 * 1000);
}

/**
 * Filtro de las comandas que ve la cocina: pedidos enviados a cocina con algún plato por
 * entregar, sin cobrar o cobrados hace menos de HORAS_COBRADO_EN_COCINA. Un cliente puede
 * pagar antes de que salgan sus platos (comidas rápidas, o pedir la cuenta antes del postre),
 * y la cocina no debe perder esa comanda. El límite de horas evita que se acumulen los platos
 * que nadie marcó como entregados.
 */
function filtroComandasDeCocina() {
  const cobradoDesde = inicioDeCobradosEnCocina();
  return {
    enviadoACocinaEn: { not: null },
    items: { some: { estadoCocina: { not: /** @type {const} */ ('entregado') } } },
    OR: [
      { estado: /** @type {const} */ ('enviado_a_cocina') },
      { estado: /** @type {const} */ ('pagado'), cerradoEn: { gte: cobradoDesde } },
    ],
  };
}

/**
 * Revisa que el rol pueda marcar ese paso de la cocina.
 * - Preparando y listo: la cocina, el cajero (en cafeterías el cajero también prepara), el
 *   administrador, el dueño y el administrador de Zenda. El mesero no.
 * - Entregado: todos, menos la cocina fuera del mostrador. En una mesa el mesero confirma que
 *   el plato llegó; un domicilio sale cuando la caja lo despacha. En mostrador la cocina sí
 *   puede ("Ya salió"), porque lo entrega ella misma.
 * @param {DatosSesion['rol']} rol
 * @param {Exclude<EstadoCocina, 'pendiente'>} estadoCocina
 * @param {{ tipo: TipoPedido }} pedido
 * @throws {AppError} 403 SIN_PERMISO
 */
function revisarPermisoCocina(rol, estadoCocina, pedido) {
  // El domiciliario no marca platos: entrega el domicilio completo.
  if (rol === 'domiciliario') {
    throw new AppError(403, 'SIN_PERMISO', 'El domiciliario entrega el domicilio completo');
  }
  if (estadoCocina === 'entregado') {
    if (rol === 'cocina' && pedido.tipo !== 'mostrador') {
      throw new AppError(
        403,
        'SIN_PERMISO',
        pedido.tipo === 'mesa'
          ? 'En las mesas, el mesero marca el plato como entregado'
          : 'Los domicilios salen cuando la caja los despacha',
      );
    }
    return;
  }
  if (!PREPARAN.some((permitido) => permitido === rol)) {
    throw new AppError(
      403,
      'SIN_PERMISO',
      'Solo la cocina marca los platos como preparando o listos',
    );
  }
}

/**
 * Da el siguiente número de pedido del día (hora de Colombia) del negocio, desde 1. Una sola
 * instrucción lo incrementa y lo devuelve, así dos cajas al tiempo nunca reciben el mismo.
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @returns {Promise<number>}
 */
async function siguienteNumeroDelDia(tx, tenantId) {
  /** @type {{ ultimo: number }[]} */
  const [contador] = await tx.$queryRaw`
    INSERT INTO contadores_pedidos (tenant_id, fecha, ultimo)
    VALUES (${tenantId}::uuid, (now() AT TIME ZONE ${ZONA_HORARIA})::date, 1)
    ON CONFLICT (tenant_id, fecha) DO UPDATE SET ultimo = contadores_pedidos.ultimo + 1
    RETURNING ultimo`;
  return contador.ultimo;
}

/**
 * Valor del domicilio que el negocio propone por defecto.
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 */
async function valorDomicilioDelNegocio(tx, tenantId) {
  const negocio = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { valorDomicilio: true },
  });
  return negocio.valorDomicilio;
}

/**
 * Los domicilios los registra y los ve la caja: tienen datos personales y dinero en la calle.
 * @param {DatosSesion['rol']} rol
 * @throws {AppError} 403 SIN_PERMISO
 */
function exigirQueManejeDomicilios(rol) {
  if (!MANEJAN_DOMICILIOS.some((permitido) => permitido === rol)) {
    throw new AppError(403, 'SIN_PERMISO', 'Los domicilios los maneja la caja');
  }
}

/**
 * Filtro de los domicilios en curso, abiertos en las últimas HORAS_DOMICILIO_EN_CURSO (para que
 * no se acumulen los que nadie cerró), sin anular y:
 * - sin entregar, o
 * - entregados sin cobrar: contra entrega, por liquidar (el dinero aún no llega a la caja).
 * @param {string | null} usuarioDomiciliario Si llega, solo los que lleva ese domiciliario.
 */
function filtroDomiciliosEnCurso(usuarioDomiciliario) {
  const abiertoDesde = new Date(Date.now() - HORAS_DOMICILIO_EN_CURSO * 60 * 60 * 1000);
  const condiciones = [
    {
      OR: [{ entrega: { is: { entregadoEn: null } } }, { estado: { in: [...ESTADOS_ABIERTOS] } }],
    },
  ];
  if (usuarioDomiciliario) {
    condiciones.push({
      entrega: { is: { domiciliario: { is: { usuarioId: usuarioDomiciliario } } } },
    });
  }
  return {
    tipo: /** @type {const} */ ('domicilio'),
    estado: { not: /** @type {const} */ ('anulado') },
    abiertoEn: { gte: abiertoDesde },
    AND: condiciones,
  };
}

/**
 * Un domicilio contra entrega se cobra cuando el domiciliario trae el dinero: no antes de que
 * salga. Si el cliente ya pagó, la caja lo cambia a pago anticipado.
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 * @throws {AppError} 409 COBRO_CONTRA_ENTREGA
 */
async function exigirQueSePuedaCobrarElDomicilio(tx, pedidoId) {
  const entrega = await tx.entregaDomicilio.findUnique({ where: { pedidoId } });
  if (entrega?.formaPago === 'contra_entrega' && !entrega.despachadoEn) {
    throw new AppError(
      409,
      'COBRO_CONTRA_ENTREGA',
      'Este domicilio es contra entrega: se cobra cuando el domiciliario traiga el dinero. ' +
        'Si el cliente ya pagó, cámbielo a pago anticipado',
    );
  }
}

/**
 * Por liquidar = domicilio contra entrega, entregado y sin cobrar.
 * @param {{ numero: number, estado: string,
 *   entrega: { formaPago: string, entregadoEn: Date | null } | null }} pedido
 * @throws {AppError} 409 si no está por liquidar.
 */
function exigirQueEstePorLiquidar(pedido) {
  const { entrega } = pedido;
  /** @param {string} codigo @param {string} motivo */
  const error = (codigo, motivo) =>
    new AppError(409, codigo, `El domicilio #${pedido.numero} ${motivo}`);
  if (pedido.estado === 'anulado') throw error('PEDIDO_ANULADO', 'está anulado');
  if (entrega?.formaPago !== 'contra_entrega') {
    throw error('DOMICILIO_ANTICIPADO', 'es de pago anticipado: no hay dinero por liquidar');
  }
  if (!entrega.entregadoEn) throw error('DOMICILIO_SIN_ENTREGAR', 'todavía no se ha entregado');
  if (pedido.estado === 'pagado') throw error('DOMICILIO_LIQUIDADO', 'ya se liquidó');
}

/**
 * Si el pedido es un domicilio que lleva el domiciliario de la sesión.
 * @param {{ entrega?: { domiciliario?: { usuarioId: string | null } | null } | null }} pedido
 * @param {DatosSesion} sesion
 */
function esSuEntrega(pedido, sesion) {
  return Boolean(
    pedido.entrega?.domiciliario?.usuarioId &&
    pedido.entrega.domiciliario.usuarioId === sesion.usuarioId,
  );
}

/**
 * Quién ve los datos de entrega (personales, Ley 1581): la caja siempre; el domiciliario, solo
 * los de sus entregas mientras estén en curso. Un domicilio entregado y cobrado ya terminó.
 * @param {{ estado: string, entrega?: { entregadoEn?: Date | null,
 *   domiciliario?: { usuarioId: string | null } | null } | null }} pedido
 * @param {DatosSesion} sesion
 */
function veDatosDeEntrega(pedido, sesion) {
  if (MANEJAN_DOMICILIOS.some((permitido) => permitido === sesion.rol)) return true;
  if (sesion.rol !== 'domiciliario' || !esSuEntrega(pedido, sesion)) return false;
  const termino = Boolean(pedido.entrega?.entregadoEn) && pedido.estado === 'pagado';
  return !termino;
}

/**
 * Busca un domicilio que todavía se pueda despachar o corregir: no anulado ni entregado.
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 */
async function buscarDomicilioPendiente(tx, pedidoId) {
  const pedido = await tx.pedido.findUnique({
    where: { id: pedidoId },
    include: { entrega: true },
  });
  if (!pedido) throw errorPedidoNoEncontrado();
  if (pedido.tipo !== 'domicilio') {
    throw new AppError(409, 'NO_ES_DOMICILIO', 'Este pedido no es un domicilio');
  }
  if (pedido.estado === 'anulado') {
    throw new AppError(409, 'PEDIDO_ANULADO', 'El pedido está anulado');
  }
  if (pedido.entrega?.entregadoEn) {
    throw new AppError(409, 'DOMICILIO_ENTREGADO', 'Este domicilio ya se entregó');
  }
  return pedido;
}

/**
 * Busca un pedido que todavía se pueda modificar o cobrar.
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 */
async function buscarPedidoAbierto(tx, pedidoId) {
  const pedido = await tx.pedido.findUnique({ where: { id: pedidoId } });
  if (!pedido) throw errorPedidoNoEncontrado();
  if (!ESTADOS_ABIERTOS.some((estado) => estado === pedido.estado)) throw errorPedidoCerrado();
  return pedido;
}

/**
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 * @param {string} itemId
 */
async function buscarItem(tx, pedidoId, itemId) {
  const item = await tx.itemPedido.findFirst({ where: { id: itemId, pedidoId } });
  if (!item) throw new AppError(404, 'ITEM_NO_ENCONTRADO', 'El ítem no existe en este pedido');
  return item;
}

/**
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 * @param {DatosSesion} sesion Quién pregunta: decide si se incluyen los datos de entrega.
 */
async function cargarPedido(tx, pedidoId, sesion) {
  const pedido = await tx.pedido.findUniqueOrThrow({
    where: { id: pedidoId },
    include: DETALLE_PEDIDO,
  });
  return presentarPedido(pedido, sesion);
}

/**
 * Como cargarPedido, pero responde 404 (y no un error interno) si el pedido no existe.
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 * @param {DatosSesion} sesion
 */
async function cargarPedidoExistente(tx, pedidoId, sesion) {
  const pedido = await tx.pedido.findUnique({ where: { id: pedidoId }, include: DETALLE_PEDIDO });
  if (!pedido) throw errorPedidoNoEncontrado();
  return presentarPedido(pedido, sesion);
}

/**
 * Si ya se guardó un ítem con esa clave de idempotencia (el mismo toque llegó antes).
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @param {string} claveIdempotencia
 */
async function existeItemConClave(tx, tenantId, claveIdempotencia) {
  const item = await tx.itemPedido.findUnique({
    where: { tenantId_claveIdempotencia: { tenantId, claveIdempotencia } },
    select: { id: true },
  });
  return item !== null;
}

/**
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @param {string} uuidOffline
 * @param {DatosSesion} sesion
 */
async function buscarPorUuidOffline(tx, tenantId, uuidOffline, sesion) {
  const pedido = await tx.pedido.findUnique({
    where: { tenantId_uuidOffline: { tenantId, uuidOffline } },
    include: DETALLE_PEDIDO,
  });
  return pedido && presentarPedido(pedido, sesion);
}

/**
 * Da forma al pedido que se entrega:
 * - Quita los datos internos del negocio.
 * - Agrega la propina que se le sugiere al cliente. Solo en mesa: es por el servicio a la
 *   mesa; en mostrador y domicilio el cliente igual puede dar una, pero no se le sugiere.
 * - Deja los datos de entrega solo a quien puede verlos (ver veDatosDeEntrega).
 * @template {{ tipo: TipoPedido, estado: string, subtotal: Prisma.Decimal,
 *   entrega?: { entregadoEn?: Date | null, domiciliario?: { usuarioId: string | null } | null }
 *   | null, tenant: { propinaSugerida: Prisma.Decimal } }} T
 * @param {T} pedido
 * @param {DatosSesion} sesion
 */
function presentarPedido({ tenant, entrega, ...pedido }, sesion) {
  const propinaSugerida =
    pedido.tipo === 'mesa'
      ? calcularPropinaSugerida(pedido.subtotal, tenant.propinaSugerida)
      : new Prisma.Decimal(0);
  return {
    ...pedido,
    ...(veDatosDeEntrega({ ...pedido, entrega }, sesion) ? { entrega } : {}),
    propinaSugerida: propinaSugerida.toFixed(2),
  };
}

/** @param {unknown} error */
function esViolacionDeUnicidad(error) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

function errorPedidoNoEncontrado() {
  return new AppError(404, 'NO_ENCONTRADO', 'El pedido no existe');
}

function errorPedidoCerrado() {
  return new AppError(409, 'PEDIDO_CERRADO', 'El pedido ya fue cobrado o anulado');
}
