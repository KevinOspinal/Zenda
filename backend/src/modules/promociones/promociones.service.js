// @ts-check
// Promociones: la gerencia las crea por producto (descuento %, lleve N pague M o precio por
// cantidad), con fechas opcionales, y se aplican solas. Crearlas, cambiarlas y borrarlas queda en
// la auditoría. Borrar una no cambia las ventas que ya la usaron.
// - SuperZenda: la caja las aplica al vender (aplicarPromociones y calculoPromociones.js).
// - Zenda (restaurantes): también pueden tener días de la semana y franja horaria (la hora
//   feliz), y se calculan con todo el pedido cada vez que cambian sus platos, hasta cobrarlo
//   (aplicarPromocionesAlPedido y calculoDelRestaurante.js).
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { aDecimal, sumar } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { hoyEnColombia } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';
import { errorNoDisponibleEnElNicho, tipoDelNegocio } from '../negocios/nichoDelNegocio.js';
import { mejorPromocion } from './calculoPromociones.js';
import { descuentosDelPedido } from './calculoDelRestaurante.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('zod').infer<typeof import('./promociones.schemas.js').esquemaPromocion>} DatosPromocion */

/** Lo que necesita la caja de una promoción para calcularla. */
const PARA_LA_CAJA = /** @type {const} */ ({
  id: true,
  productoId: true,
  nombre: true,
  tipo: true,
  porcentaje: true,
  lleve: true,
  pague: true,
  cantidadMinima: true,
  precioPromocion: true,
});

/** Y lo que necesita en un restaurante: también sus fechas, sus días y su franja. */
const CON_HORARIO = /** @type {const} */ ({
  ...PARA_LA_CAJA,
  desde: true,
  hasta: true,
  diasSemana: true,
  horaDesde: true,
  horaHasta: true,
});

// ───────────────────────────── Para la gerencia ─────────────────────────────

/**
 * Todas las promociones, de la más reciente a la más antigua, con su producto y su estado de hoy:
 * vigente, programada (aún no empieza), vencida o pausada.
 * @param {DatosSesion} sesion
 */
export function listarPromociones(sesion) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const promociones = await tx.promocion.findMany({
      orderBy: { creadoEn: 'desc' },
      include: { producto: { select: { id: true, nombre: true, precio: true, unidad: true } } },
    });
    const hoy = hoyEnColombia();
    return promociones.map((promocion) => presentar(promocion, hoy));
  });
}

/**
 * Crea una promoción.
 * @param {DatosSesion} sesion
 * @param {DatosPromocion} datos
 * @throws {AppError} 404 PRODUCTO_NO_ENCONTRADO.
 */
export function crearPromocion(sesion, datos) {
  return conNegocio(sesion.tenantId, async (tx) => {
    await exigirHorarioDelNicho(tx, sesion.tenantId, datos);
    await exigirProducto(tx, datos.productoId);
    const promocion = await tx.promocion.create({
      data: { tenantId: sesion.tenantId, ...paraGuardar(datos) },
      include: { producto: { select: { id: true, nombre: true, precio: true, unidad: true } } },
    });
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.CREAR_PROMOCION,
      entidad: 'promociones',
      entidadId: promocion.id,
      detalle: { nombre: promocion.nombre, producto: promocion.producto.nombre },
    });
    return presentar(promocion, hoyEnColombia());
  });
}

/**
 * Cambia una promoción (se manda completa). Las ventas que ya la usaron no cambian.
 * @param {DatosSesion} sesion
 * @param {string} id
 * @param {DatosPromocion} datos
 * @throws {AppError} 404 PROMOCION_NO_ENCONTRADA o PRODUCTO_NO_ENCONTRADO.
 */
export function actualizarPromocion(sesion, id, datos) {
  return conNegocio(sesion.tenantId, async (tx) => {
    await exigirPromocion(tx, id);
    await exigirHorarioDelNicho(tx, sesion.tenantId, datos);
    await exigirProducto(tx, datos.productoId);
    const promocion = await tx.promocion.update({
      where: { id },
      data: paraGuardar(datos),
      include: { producto: { select: { id: true, nombre: true, precio: true, unidad: true } } },
    });
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.EDITAR_PROMOCION,
      entidad: 'promociones',
      entidadId: id,
      detalle: {
        nombre: promocion.nombre,
        producto: promocion.producto.nombre,
        activa: promocion.activa,
      },
    });
    return presentar(promocion, hoyEnColombia());
  });
}

/**
 * Borra una promoción. Las ventas que la usaron conservan su descuento.
 * @param {DatosSesion} sesion
 * @param {string} id
 * @throws {AppError} 404 PROMOCION_NO_ENCONTRADA.
 */
export function eliminarPromocion(sesion, id) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const promocion = await exigirPromocion(tx, id);
    await tx.promocion.delete({ where: { id } });
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.ELIMINAR_PROMOCION,
      entidad: 'promociones',
      entidadId: id,
      detalle: { nombre: promocion.nombre },
    });
  });
}

// ───────────────────────────── En la caja ─────────────────────────────

/**
 * Las promociones que rigen hoy (por sus fechas), para que la caja de SuperZenda muestre el total
 * con ellas y el menú de un restaurante las muestre en cada plato. Traen sus días y su franja: en
 * un restaurante, la pantalla decide si la hora feliz ya empezó o ya pasó (en SuperZenda van sin
 * días ni franja). El descuento de un pedido lo sigue calculando el API.
 * @param {DatosSesion} sesion
 */
export function promocionesDeHoy(sesion) {
  return conNegocio(sesion.tenantId, async (tx) =>
    (await vigentes(tx, undefined, CON_HORARIO)).map((promocion) => ({
      ...promocion,
      porcentaje: promocion.porcentaje?.toFixed(2) ?? null,
      cantidadMinima: promocion.cantidadMinima?.toString() ?? null,
      precioPromocion: promocion.precioPromocion?.toFixed(2) ?? null,
      desde: promocion.desde?.toISOString().slice(0, 10) ?? null,
      hasta: promocion.hasta?.toISOString().slice(0, 10) ?? null,
      horaDesde: horaComoTexto(promocion.horaDesde),
      horaHasta: horaComoTexto(promocion.horaHasta),
    })),
  );
}

/**
 * Aplica las promociones de hoy a los productos de una venta: a cada producto, la que más le
 * descuenta, contando toda su cantidad (aunque venga en varias líneas, como lo pesado). El
 * descuento se reparte entre sus líneas en orden, sin pasar de lo que vale cada una.
 * Cambia las filas: les pone `descuento` y `promocionId`.
 * @param {TransaccionPrisma} tx
 * @param {{ productoId: string, cantidad: any, precioUnitario: any, descuento?: any,
 *   promocionId?: string | null }[]} filas
 * @param {Map<string, { unidad: string }>} productos
 */
export async function aplicarPromociones(tx, filas, productos) {
  const ids = [...new Set(filas.map((fila) => fila.productoId))];
  const deHoy = await vigentes(tx, ids);
  if (!deHoy.length) return;

  for (const productoId of ids) {
    const suyas = deHoy.filter((promocion) => promocion.productoId === productoId);
    if (!suyas.length) continue;
    const lineas = filas.filter((fila) => fila.productoId === productoId);
    const cantidad = lineas.reduce((total, fila) => total.plus(fila.cantidad), aDecimal(0));
    const mejor = mejorPromocion(suyas, {
      precio: lineas[0].precioUnitario,
      cantidad,
      unidad: productos.get(productoId)?.unidad ?? 'unidad',
    });
    if (!mejor) continue;

    let porRepartir = mejor.descuento;
    for (const fila of lineas) {
      if (!porRepartir.greaterThan(0)) break;
      const parte = porRepartir.lessThan(aDecimal(fila.precioUnitario).times(fila.cantidad))
        ? porRepartir
        : aDecimal(fila.precioUnitario).times(fila.cantidad);
      fila.descuento = parte;
      fila.promocionId = mejor.promocion.id;
      porRepartir = porRepartir.minus(parte);
    }
  }
}

// ───────────────────────────── En un pedido de restaurante ─────────────────────────────

/**
 * Recalcula las promociones de un pedido de restaurante con todos sus platos (ver
 * calculoDelRestaurante.js) y guarda en cada ítem su descuento y su promoción. Se llama antes de
 * recalcular los totales, mientras el pedido no se ha cobrado. Sin el módulo, los descuentos que
 * hubiera se quitan.
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 * @param {{ conModulo: boolean }} opciones
 */
export async function aplicarPromocionesAlPedido(tx, pedidoId, { conModulo }) {
  const items = await tx.itemPedido.findMany({
    where: { pedidoId },
    select: {
      id: true,
      productoId: true,
      cantidad: true,
      precioUnitario: true,
      creadoEn: true,
      descuento: true,
      promocionId: true,
      opciones: { select: { precioExtra: true } },
    },
  });
  const descuentos = await descuentosDeLosPlatos(tx, items, { conModulo });

  // Solo se guardan los ítems cuyo descuento cambió.
  for (const item of items) {
    const nuevo = descuentos.get(item.id);
    const descuento = nuevo?.descuento ?? aDecimal(0);
    const promocionId = nuevo?.promocionId ?? null;
    if (!aDecimal(item.descuento).equals(descuento) || item.promocionId !== promocionId) {
      await tx.itemPedido.update({ where: { id: item.id }, data: { descuento, promocionId } });
    }
  }
}

/**
 * Los descuentos que tendrían unos platos de restaurante si fueran un pedido, sin guardar nada:
 * los usa el pedido al recalcularse y la vista previa de dividir la cuenta (cada cuenta sola).
 * @param {TransaccionPrisma} tx
 * @param {{ id: string, productoId: string, cantidad: any, precioUnitario: any, creadoEn: Date,
 *   opciones: { precioExtra: any }[] }[]} platos
 * @param {{ conModulo: boolean }} opciones Sin el módulo de promociones no hay descuentos.
 */
export async function descuentosDeLosPlatos(tx, platos, { conModulo }) {
  const promociones =
    conModulo && platos.length
      ? await tx.promocion.findMany({
          where: {
            activa: true,
            productoId: { in: [...new Set(platos.map((plato) => plato.productoId))] },
          },
          select: CON_HORARIO,
        })
      : [];
  return descuentosDelPedido(
    promociones,
    platos.map((plato) => ({
      ...plato,
      // El precio del menú: el del ítem sin lo que suman sus adiciones.
      precioDelPlato: aDecimal(plato.precioUnitario).minus(
        sumar(plato.opciones.map((opcion) => opcion.precioExtra)),
      ),
    })),
  );
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * Los días de la semana y la franja horaria son de los restaurantes: en SuperZenda la caja
 * calcula las promociones sola (también sin conexión) con las del día.
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @param {DatosPromocion} datos
 * @throws {AppError} 403 NO_DISPONIBLE_EN_ESTE_NEGOCIO.
 */
async function exigirHorarioDelNicho(tx, tenantId, datos) {
  const conHorario = Boolean(datos.diasSemana?.length || datos.horaDesde || datos.horaHasta);
  if (conHorario && (await tipoDelNegocio(tx, tenantId)) === 'supermercado') {
    throw errorNoDisponibleEnElNicho('supermercado', 'Elegir días y horas de una promoción');
  }
}

/** Una hora HH:MM como la guarda Prisma (un TIME es un Date del 1 de enero de 1970, en UTC). */
const comoHora = (/** @type {string | null | undefined} */ hora) =>
  hora ? new Date(`1970-01-01T${hora}:00Z`) : null;
/** Y al revés: el TIME de Prisma como HH:MM. */
const horaComoTexto = (/** @type {Date | null} */ hora) =>
  hora?.toISOString().slice(11, 16) ?? null;

/**
 * Las promociones activas cuyo rango de fechas incluye hoy (hora de Colombia).
 * @template {typeof PARA_LA_CAJA} T
 * @param {TransaccionPrisma} tx
 * @param {string[]} [productoIds] Solo las de estos productos.
 * @param {T} [campos] Lo que se trae de cada una (lo de la caja si no se dice).
 */
function vigentes(tx, productoIds, campos) {
  const hoy = new Date(`${hoyEnColombia()}T00:00:00Z`);
  return tx.promocion.findMany({
    where: {
      activa: true,
      ...(productoIds ? { productoId: { in: productoIds } } : {}),
      AND: [
        { OR: [{ desde: null }, { desde: { lte: hoy } }] },
        { OR: [{ hasta: null }, { hasta: { gte: hoy } }] },
      ],
    },
    select: /** @type {T} */ (campos ?? PARA_LA_CAJA),
  });
}

/**
 * Los datos de una promoción como se guardan: solo los de su tipo (los demás en null).
 * @param {DatosPromocion} datos
 */
function paraGuardar(datos) {
  /** @param {string | null | undefined} dia */
  const comoFecha = (dia) => (dia ? new Date(`${dia}T00:00:00Z`) : null);
  return {
    productoId: datos.productoId,
    nombre: datos.nombre,
    tipo: datos.tipo,
    porcentaje: datos.tipo === 'descuento' ? datos.porcentaje : null,
    lleve: datos.tipo === 'lleve_pague' ? datos.lleve : null,
    pague: datos.tipo === 'lleve_pague' ? datos.pague : null,
    cantidadMinima: datos.tipo === 'precio_por_cantidad' ? datos.cantidadMinima : null,
    precioPromocion: datos.tipo === 'precio_por_cantidad' ? datos.precioPromocion : null,
    desde: comoFecha(datos.desde),
    hasta: comoFecha(datos.hasta),
    // Los días, sin repetir y en orden (0 = domingo).
    diasSemana: [...new Set(datos.diasSemana ?? [])].sort((a, b) => a - b),
    horaDesde: comoHora(datos.horaDesde),
    horaHasta: comoHora(datos.horaHasta),
    activa: datos.activa ?? true,
  };
}

/**
 * Una promoción para responder: fechas AAAA-MM-DD, dinero con centavos y su estado de hoy.
 * @param {any} promocion
 * @param {string} hoy AAAA-MM-DD
 */
function presentar(promocion, hoy) {
  /** @param {Date | null} fecha */
  const dia = (fecha) => fecha?.toISOString().slice(0, 10) ?? null;
  const desde = dia(promocion.desde);
  const hasta = dia(promocion.hasta);
  const estado = !promocion.activa
    ? 'pausada'
    : desde && desde > hoy
      ? 'programada'
      : hasta && hasta < hoy
        ? 'vencida'
        : 'vigente';
  return {
    ...promocion,
    porcentaje: promocion.porcentaje?.toFixed(2) ?? null,
    cantidadMinima: promocion.cantidadMinima?.toString() ?? null,
    precioPromocion: promocion.precioPromocion?.toFixed(2) ?? null,
    desde,
    hasta,
    horaDesde: horaComoTexto(promocion.horaDesde),
    horaHasta: horaComoTexto(promocion.horaHasta),
    estado,
    producto: { ...promocion.producto, precio: promocion.producto.precio.toFixed(2) },
  };
}

/**
 * @param {TransaccionPrisma} tx
 * @param {string} productoId
 */
async function exigirProducto(tx, productoId) {
  const producto = await tx.producto.findUnique({
    where: { id: productoId },
    select: { id: true },
  });
  if (!producto) throw new AppError(404, 'PRODUCTO_NO_ENCONTRADO', 'El producto no existe');
}

/**
 * @param {TransaccionPrisma} tx
 * @param {string} id
 */
async function exigirPromocion(tx, id) {
  const promocion = await tx.promocion.findUnique({ where: { id } });
  if (!promocion) {
    throw new AppError(404, 'PROMOCION_NO_ENCONTRADA', 'La promoción no existe');
  }
  return promocion;
}
