// @ts-check
// Puntos por compra (SuperZenda): el cliente acumula puntos con cada compra y paga con ellos.
// - El negocio fija las reglas: cada cuántos pesos pagados se gana 1 punto (pesosPorPunto) y
//   cuánto vale un punto al pagar (valorDelPunto). Sin las dos, el programa está apagado.
// - Se ganan al cobrar una venta a nombre de un cliente, por lo que pagó con dinero (lo pagado
//   con puntos no da puntos). Se redondea hacia abajo: $9.900 con 1 punto por $1.000 son 9.
// - En la caja, "puntos" es un método de pago: se descuentan los puntos que cubren ese valor
//   (redondeando hacia arriba). Si no le alcanzan, se rechaza y se dice cuántos tiene.
// - Si se anula la venta, se le devuelven los que usó y se le quitan los que ganó (nunca queda
//   en negativo: si ya los gastó, queda en 0).
// - Si devuelve productos, lo mismo con la parte que corresponde a lo devuelto (ver
//   devoluciones/calculoDevoluciones.js).
// Cada cambio queda en movimientos_puntos con los puntos que le quedaron (su historial).
import { aDecimal, formatearPesos, sumar } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { conNegocio } from '../../lib/negocio.js';
import { errorNoDisponibleEnElNicho } from '../negocios/nichoDelNegocio.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {{ pesosPorPunto: string | null, valorDelPunto: string | null }} ReglasDePuntos */

/** Movimientos que trae el historial, del más reciente al más antiguo. */
const MAXIMO_MOVIMIENTOS = 200;
/** Clientes que trae la lista, de los que más puntos tienen a los que menos. */
const MAXIMO_CLIENTES = 500;

/** Lo que se muestra de un cliente en los puntos. */
const DATOS_DEL_CLIENTE = /** @type {const} */ ({
  id: true,
  nombre: true,
  tipoDocumento: true,
  numeroDocumento: true,
  telefono: true,
  puntos: true,
});

// ───────────────────────────── Al cobrar ─────────────────────────────

/**
 * Descuenta los puntos con que se pagó y suma los que ganó con la venta. Corre dentro del cobro,
 * con los pagos ya cuadrados.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {{ tipo: string, clienteId?: string, pedidoId: string,
 *   pagos: { metodo: string, monto: import('../../lib/dinero.js').ValorNumerico }[] }} datos
 * @returns {Promise<{ ganados: number, usados: number, saldo: number } | null>} null si no
 *   hubo cliente o el programa está apagado.
 * @throws {AppError} 403 NO_DISPONIBLE_EN_ESTE_NEGOCIO; 422 CLIENTE_REQUERIDO,
 *   PUNTOS_APAGADOS o PUNTOS_INSUFICIENTES.
 */
export async function puntosDeLaVenta(tx, sesion, { tipo, clienteId, pedidoId, pagos }) {
  // 1. Lo pagado con puntos: solo en SuperZenda y a nombre de un cliente.
  const conPuntos = sumar(pagos.filter((pago) => pago.metodo === 'puntos').map((p) => p.monto));
  const pagaConPuntos = conPuntos.greaterThan(0);
  if (tipo !== 'supermercado') {
    if (pagaConPuntos) throw errorNoDisponibleEnElNicho(tipo, 'Pagar con puntos');
    return null;
  }
  if (!clienteId) {
    if (pagaConPuntos) {
      throw new AppError(422, 'CLIENTE_REQUERIDO', 'Para pagar con puntos, elige al cliente');
    }
    return null;
  }

  // 2. Las reglas del programa.
  const reglas = await leerReglas(tx, sesion.tenantId);
  if (pagaConPuntos && !reglas.valorDelPunto) {
    throw new AppError(422, 'PUNTOS_APAGADOS', 'El programa de puntos está apagado');
  }
  if (!reglas.pesosPorPunto && !pagaConPuntos) return null;

  // 3. Los puntos que usa para pagar: los que cubren ese valor, si le alcanzan.
  const cliente = await bloquearCliente(tx, clienteId);
  let saldo = cliente.puntos;
  const usados = pagaConPuntos
    ? conPuntos
        .dividedBy(/** @type {any} */ (reglas.valorDelPunto))
        .ceil()
        .toNumber()
    : 0;
  if (usados > saldo) {
    throw new AppError(
      422,
      'PUNTOS_INSUFICIENTES',
      `${cliente.nombre} tiene ${saldo} puntos (${formatearPesos(aDecimal(saldo).times(/** @type {any} */ (reglas.valorDelPunto)))}): no alcanzan para pagar ${formatearPesos(conPuntos)}`,
    );
  }
  if (usados > 0) {
    saldo -= usados;
    await guardarMovimiento(tx, sesion, cliente.id, {
      tipo: 'usados',
      puntos: -usados,
      saldo,
      pedidoId,
    });
  }

  // 4. Los que gana: por lo que pagó con dinero, redondeando hacia abajo.
  const conDinero = sumar(pagos.map((pago) => pago.monto)).minus(conPuntos);
  const ganados = reglas.pesosPorPunto
    ? conDinero.dividedBy(reglas.pesosPorPunto).floor().toNumber()
    : 0;
  if (ganados > 0) {
    saldo += ganados;
    await guardarMovimiento(tx, sesion, cliente.id, {
      tipo: 'ganados',
      puntos: ganados,
      saldo,
      pedidoId,
    });
  }

  if (saldo !== cliente.puntos) {
    await tx.cliente.update({ where: { id: cliente.id }, data: { puntos: saldo } });
  }
  return { ganados, usados, saldo };
}

/**
 * Deshace los puntos de una venta que se anuló: devuelve los que usó y quita los que ganó.
 * Corre dentro de la anulación. Si la venta no movió puntos, no hace nada.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 */
export async function revertirPuntosDeLaVenta(tx, sesion, pedidoId) {
  const movimientos = await tx.movimientoPuntos.groupBy({
    by: ['clienteId'],
    where: { pedidoId, tipo: { in: ['ganados', 'usados'] } },
    _sum: { puntos: true },
  });
  for (const { clienteId, _sum } of movimientos) {
    const neto = _sum.puntos ?? 0;
    if (neto === 0) continue;
    const cliente = await bloquearCliente(tx, clienteId);
    // Si ya gastó los que ganó, queda en 0 (nunca en negativo).
    const saldo = Math.max(cliente.puntos - neto, 0);
    if (saldo === cliente.puntos) continue;
    await tx.cliente.update({ where: { id: clienteId }, data: { puntos: saldo } });
    await guardarMovimiento(tx, sesion, clienteId, {
      tipo: 'anulacion',
      puntos: saldo - cliente.puntos,
      saldo,
      pedidoId,
    });
  }
}

/**
 * Ajusta los puntos de un cliente por productos que devolvió: le devuelve la parte de los que
 * usó y le quita la parte de los que ganó. Corre dentro de la devolución. Nunca queda en
 * negativo: si ya gastó los que ganó, queda en 0.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {{ clienteId: string, pedidoId: string, devueltos: number, quitados: number }} datos
 * @returns {Promise<number>} Lo que cambiaron de verdad sus puntos (positivo si ganó).
 */
export async function ajustarPuntosPorDevolucion(tx, sesion, datos) {
  const { clienteId, pedidoId, devueltos, quitados } = datos;
  if (devueltos === quitados) return 0;
  const cliente = await bloquearCliente(tx, clienteId);
  const saldo = Math.max(cliente.puntos + devueltos - quitados, 0);
  if (saldo === cliente.puntos) return 0;
  await tx.cliente.update({ where: { id: clienteId }, data: { puntos: saldo } });
  await guardarMovimiento(tx, sesion, clienteId, {
    tipo: 'devolucion',
    puntos: saldo - cliente.puntos,
    saldo,
    pedidoId,
  });
  return saldo - cliente.puntos;
}

// ───────────────────────────── Para consultar ─────────────────────────────

/**
 * Los clientes que tienen puntos, de los que más tienen a los que menos, con lo que valen; los
 * puntos que hay en total (lo que el negocio debe en puntos) y las reglas del programa.
 * @param {DatosSesion} sesion
 */
export function listarClientesConPuntos(sesion) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const reglas = await leerReglas(tx, sesion.tenantId);
    const [clientes, total] = await Promise.all([
      tx.cliente.findMany({
        where: { puntos: { gt: 0 } },
        select: DATOS_DEL_CLIENTE,
        orderBy: [{ puntos: 'desc' }, { nombre: 'asc' }],
        take: MAXIMO_CLIENTES,
      }),
      tx.cliente.aggregate({ where: { puntos: { gt: 0 } }, _sum: { puntos: true }, _count: true }),
    ]);
    const enCirculacion = total._sum.puntos ?? 0;
    return {
      reglas,
      enCirculacion,
      valorEnPesos: valorEnPesos(enCirculacion, reglas),
      conPuntos: total._count,
      clientes: clientes.map((cliente) => presentar(cliente, reglas)),
    };
  });
}

/**
 * Los puntos de un cliente, lo que valen, las reglas del programa y su historial, del más
 * reciente al más antiguo (con la venta y quién la cobró).
 * @param {DatosSesion} sesion
 * @param {string} clienteId
 * @throws {AppError} 404 CLIENTE_NO_ENCONTRADO.
 */
export function historialDePuntos(sesion, clienteId) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const cliente = await tx.cliente.findUnique({
      where: { id: clienteId },
      select: DATOS_DEL_CLIENTE,
    });
    if (!cliente) throw errorClienteNoEncontrado();
    const reglas = await leerReglas(tx, sesion.tenantId);
    const movimientos = await tx.movimientoPuntos.findMany({
      where: { clienteId },
      orderBy: { creadoEn: 'desc' },
      take: MAXIMO_MOVIMIENTOS,
      select: {
        id: true,
        tipo: true,
        puntos: true,
        saldo: true,
        creadoEn: true,
        pedido: { select: { id: true, numero: true, total: true } },
        usuario: { select: { id: true, nombre: true } },
      },
    });
    return { cliente: presentar(cliente, reglas), reglas, movimientos };
  });
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * Las reglas del programa del negocio, en pesos con centavos ("1000.00"); null si no están.
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @returns {Promise<ReglasDePuntos>}
 */
async function leerReglas(tx, tenantId) {
  const negocio = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { pesosPorPunto: true, valorDelPunto: true },
  });
  return {
    pesosPorPunto: negocio.pesosPorPunto?.toFixed(2) ?? null,
    valorDelPunto: negocio.valorDelPunto?.toFixed(2) ?? null,
  };
}

/**
 * Lee un cliente bloqueando su fila: dos cobros al mismo tiempo no deben dejar mal sus puntos.
 * @param {TransaccionPrisma} tx
 * @param {string} clienteId
 */
async function bloquearCliente(tx, clienteId) {
  await tx.$queryRaw`SELECT id FROM clientes WHERE id = ${clienteId}::uuid FOR UPDATE`;
  const cliente = await tx.cliente.findUnique({
    where: { id: clienteId },
    select: DATOS_DEL_CLIENTE,
  });
  if (!cliente) throw errorClienteNoEncontrado();
  return cliente;
}

/**
 * Guarda un movimiento del historial de puntos.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {string} clienteId
 * @param {{ tipo: 'ganados' | 'usados' | 'anulacion' | 'devolucion', puntos: number, saldo: number,
 *   pedidoId: string }} movimiento
 */
function guardarMovimiento(tx, sesion, clienteId, movimiento) {
  return tx.movimientoPuntos.create({
    data: { tenantId: sesion.tenantId, clienteId, usuarioId: sesion.usuarioId, ...movimiento },
  });
}

/**
 * Lo que valen unos puntos al pagar ("12500.00"); null si el programa no deja pagar con ellos.
 * @param {number} puntos
 * @param {ReglasDePuntos} reglas
 */
function valorEnPesos(puntos, reglas) {
  return reglas.valorDelPunto ? aDecimal(puntos).times(reglas.valorDelPunto).toFixed(2) : null;
}

/**
 * Un cliente con sus puntos y lo que valen.
 * @param {{ puntos: number }} cliente
 * @param {ReglasDePuntos} reglas
 */
function presentar(cliente, reglas) {
  return { ...cliente, valorEnPesos: valorEnPesos(cliente.puntos, reglas) };
}

function errorClienteNoEncontrado() {
  return new AppError(404, 'CLIENTE_NO_ENCONTRADO', 'El cliente no existe');
}
