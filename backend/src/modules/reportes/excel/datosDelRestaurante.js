// @ts-check
// Las cifras del informe en Excel de Zenda (restaurantes y cafeterías), listas para las hojas.
//
// Sigue las reglas de los reportes de la pantalla (reportes.service.js) y del informe de
// SuperZenda (datosDelInforme.js), del que reutiliza las ventas por día y los cierres de caja:
// - Un pedido cuenta en el día en que se cobró. Los anulados nunca suman a las ventas.
// - Los platos y las opciones salen de los mismos servicios que usa el tablero del dueño.
// - Las propinas van aparte: no son ventas del negocio (el cliente las paga con la cuenta).
// - Cada cierre de caja se cuenta como en el resumen del turno.
// Un restaurante no tiene devoluciones (son de SuperZenda): lo que no se debía cobrar se anula.
//
// Las fechas salen en hora de Colombia "de pared", como en el informe de SuperZenda.
import { aDecimal } from '../../../lib/dinero.js';
import { rangoDeDias } from '../../../lib/fechas.js';
import { ACCIONES } from '../../../lib/auditoria.js';
import { conNegocio } from '../../../lib/negocio.js';
import { tieneModulo } from '../../negocios/modulosDelNegocio.js';
import { obtenerPromocionesDelPeriodo } from '../promocionesDelPeriodo.service.js';
import { obtenerVentasPorOpcion, obtenerVentasPorProducto } from '../reportes.service.js';
import {
  CAUSAS_MERMA,
  cantidadConUnidad,
  cierresDeCaja,
  horaDeColombia,
  pesos,
  ventasPorDia,
} from './datosDelInforme.js';

/** @typedef {import('../../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('./datosDelInforme.js').Filtro} Filtro */
/** @typedef {{ desde: string, hasta: string }} Rango */

/**
 * Un renglón de la hoja de anulaciones, mermas y gastos.
 * @typedef {object} Movimiento
 * @property {Date} fecha
 * @property {'Anulación' | 'Merma' | 'Retiro' | 'Gasto'} tipo
 * @property {string} detalle
 * @property {number | null} valor Vacío en una merma de un producto sin costo.
 * @property {string} motivo
 * @property {string} hizo
 * @property {string} autorizo
 */

/**
 * Todo lo que va en el informe del periodo de un restaurante.
 * @param {DatosSesion} sesion
 * @param {Rango} rango
 */
export async function obtenerDatosDelRestaurante(sesion, rango) {
  // Los platos, las opciones y las promociones, con los mismos servicios del tablero (cada uno en
  // su transacción).
  const [vendidos, opciones, promociones] = await Promise.all([
    obtenerVentasPorProducto(sesion, rango),
    obtenerVentasPorOpcion(sesion, rango),
    obtenerPromocionesDelPeriodo(sesion, rango),
  ]);

  return conNegocio(sesion.tenantId, async (tx) => {
    const { inicio, fin } = rangoDeDias(rango.desde, rango.hasta);
    const filtro = { tenantId: sesion.tenantId, inicio, fin };
    const negocio = await tx.tenant.findUniqueOrThrow({
      where: { id: sesion.tenantId },
      select: { nombre: true, nit: true, ciudad: true },
    });
    const usuario = await tx.usuario.findUnique({
      where: { id: sesion.usuarioId },
      select: { nombre: true },
    });
    // La hoja de domicilios va si el plan los trae o si hubo alguno en el periodo.
    const domicilios = await entregasPorDomiciliario(tx, filtro);
    const conDomicilios =
      domicilios.length > 0 || (await tieneModulo(tx, sesion.tenantId, 'domicilios'));
    // La de promociones, igual: si el plan las trae o si se usó alguna.
    const conPromociones =
      promociones.promociones.length > 0 || (await tieneModulo(tx, sesion.tenantId, 'promociones'));

    return {
      negocio,
      generadoPor: usuario?.nombre ?? '',
      generadoEn: new Date(),
      rango,
      dias: await ventasPorDia(tx, filtro, rango),
      platos: vendidos.productos,
      opciones: opciones.opciones,
      meseros: await ventasPorMesero(tx, filtro),
      domicilios: conDomicilios ? domicilios : null,
      promociones: conPromociones ? promociones : null,
      cierres: await cierresDeCaja(tx, filtro),
      movimientos: await anulacionesMermasYGastos(tx, filtro),
    };
  });
}

/**
 * Lo que vendió cada persona que atendió (el mesero del pedido; en el mostrador, quien lo
 * registró), de quien más vendió a quien menos, con sus propinas.
 * @param {TransaccionPrisma} tx
 * @param {Filtro} filtro
 */
async function ventasPorMesero(tx, { inicio, fin }) {
  const grupos = await tx.pedido.groupBy({
    by: ['meseroId'],
    where: { estado: 'pagado', cerradoEn: { gte: inicio, lt: fin } },
    _count: { _all: true },
    _sum: { total: true, propina: true },
  });
  const usuarios = await tx.usuario.findMany({
    where: { id: { in: grupos.map((grupo) => grupo.meseroId) } },
    select: { id: true, nombre: true },
  });
  const nombrePorId = new Map(usuarios.map((usuario) => [usuario.id, usuario.nombre]));
  return grupos
    .map((grupo) => ({
      nombre: nombrePorId.get(grupo.meseroId) ?? '',
      pedidos: grupo._count._all,
      ventas: pesos(grupo._sum.total),
      propinas: pesos(grupo._sum.propina),
    }))
    .sort((a, b) => b.ventas - a.ventas || a.nombre.localeCompare(b.nombre, 'es'));
}

/**
 * Los domicilios cobrados en el periodo, por domiciliario (de quien más entregó a quien menos).
 * El valor de los pedidos ya trae el del domicilio, como el total de cada pedido.
 * @param {TransaccionPrisma} tx
 * @param {Filtro} filtro
 */
async function entregasPorDomiciliario(tx, { inicio, fin }) {
  const pedidos = await tx.pedido.findMany({
    where: { tipo: 'domicilio', estado: 'pagado', cerradoEn: { gte: inicio, lt: fin } },
    select: {
      total: true,
      valorDomicilio: true,
      entrega: { select: { domiciliario: { select: { id: true, nombre: true } } } },
    },
  });

  /** @type {Map<string, { nombre: string, entregas: number, pedidos: import('decimal.js').Decimal, domicilios: import('decimal.js').Decimal }>} */
  const porDomiciliario = new Map();
  for (const pedido of pedidos) {
    const domiciliario = pedido.entrega?.domiciliario;
    const clave = domiciliario?.id ?? 'sin-asignar';
    const fila = porDomiciliario.get(clave) ?? {
      nombre: domiciliario?.nombre ?? 'Sin domiciliario',
      entregas: 0,
      pedidos: aDecimal(0),
      domicilios: aDecimal(0),
    };
    fila.entregas += 1;
    fila.pedidos = fila.pedidos.plus(aDecimal(pedido.total));
    fila.domicilios = fila.domicilios.plus(aDecimal(pedido.valorDomicilio));
    porDomiciliario.set(clave, fila);
  }
  return [...porDomiciliario.values()]
    .map((fila) => ({
      nombre: fila.nombre,
      entregas: fila.entregas,
      valorPedidos: fila.pedidos.toNumber(),
      valorDomicilios: fila.domicilios.toNumber(),
    }))
    .sort((a, b) => b.entregas - a.entregas || a.nombre.localeCompare(b.nombre, 'es'));
}

/**
 * Anulaciones, mermas, retiros y gastos del periodo, del más antiguo al más reciente. Las
 * anulaciones cuentan como en el resumen: por el día del pedido que se anuló.
 * @param {TransaccionPrisma} tx
 * @param {Filtro} filtro
 * @returns {Promise<Movimiento[]>}
 */
async function anulacionesMermasYGastos(tx, filtro) {
  const movimientos = [
    ...(await anulaciones(tx, filtro)),
    ...(await mermas(tx, filtro)),
    ...(await retirosYGastos(tx, filtro)),
  ];
  return movimientos
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime())
    .map((movimiento) => ({ ...movimiento, fecha: horaDeColombia(movimiento.fecha) }));
}

/**
 * Los pedidos anulados, con dónde estaban (mesa, mostrador o domicilio), si ya se habían cobrado,
 * y el motivo y quién anuló según la auditoría.
 * @param {TransaccionPrisma} tx
 * @param {Filtro} filtro
 * @returns {Promise<Movimiento[]>}
 */
async function anulaciones(tx, { inicio, fin }) {
  const anulados = await tx.pedido.findMany({
    where: { estado: 'anulado', cerradoEn: { gte: inicio, lt: fin } },
    select: {
      id: true,
      cerradoEn: true,
      total: true,
      tipo: true,
      numero: true,
      nombreCliente: true,
      mesa: { select: { nombre: true } },
      _count: { select: { items: true } },
    },
  });
  if (!anulados.length) return [];
  const registros = await tx.auditoria.findMany({
    where: { accion: ACCIONES.ANULAR_VENTA, entidadId: { in: anulados.map((p) => p.id) } },
    select: { entidadId: true, fecha: true, detalle: true, usuario: { select: { nombre: true } } },
  });

  return anulados.map((pedido) => {
    const registro = registros.find((r) => r.entidadId === pedido.id);
    const detalle =
      /** @type {{ motivo?: string, estadoAnterior?: string, autorizadoPor?: { nombre?: string } }} */ (
        registro?.detalle ?? {}
      );
    const lineas = pedido._count.items;
    const donde =
      pedido.tipo === 'mesa'
        ? (pedido.mesa?.nombre ?? 'Mesa')
        : `${pedido.tipo === 'domicilio' ? 'Domicilio' : 'Mostrador'} #${pedido.numero}` +
          (pedido.nombreCliente ? ` (${pedido.nombreCliente})` : '');
    return {
      fecha: registro?.fecha ?? /** @type {Date} */ (pedido.cerradoEn),
      tipo: /** @type {const} */ ('Anulación'),
      detalle: [
        donde,
        `${lineas} ${lineas === 1 ? 'producto' : 'productos'}`,
        // Anular lo que ya se cobró devuelve el dinero: vale la pena verlo.
        ...(detalle.estadoAnterior === 'pagado' ? ['ya cobrado'] : []),
      ].join(' · '),
      valor: pesos(pedido.total),
      motivo: detalle.motivo ?? '',
      hizo: registro?.usuario?.nombre ?? '',
      autorizo: detalle.autorizadoPor?.nombre ?? registro?.usuario?.nombre ?? '',
    };
  });
}

/**
 * Las mermas del inventario (lo que se dañó, se venció o se consumió en el negocio), a costo.
 * @param {TransaccionPrisma} tx
 * @param {Filtro} filtro
 * @returns {Promise<Movimiento[]>}
 */
async function mermas(tx, { inicio, fin }) {
  const registradas = await tx.movimientoInventario.findMany({
    where: { tipo: 'merma', fecha: { gte: inicio, lt: fin } },
    select: {
      fecha: true,
      cantidad: true,
      costoUnitario: true,
      motivo: true,
      causaMerma: true,
      producto: { select: { nombre: true, unidad: true } },
      usuario: { select: { nombre: true } },
    },
  });
  return registradas.map((merma) => {
    const cantidad = aDecimal(merma.cantidad).abs();
    const causa = merma.causaMerma ? CAUSAS_MERMA[merma.causaMerma] : '';
    return {
      fecha: merma.fecha,
      tipo: /** @type {const} */ ('Merma'),
      detalle: `${merma.producto.nombre} ${cantidadConUnidad(cantidad, merma.producto.unidad)}`,
      // A costo: lo que se perdió. Sin costo, no se sabe cuánto (queda vacío).
      valor: merma.costoUnitario ? pesos(cantidad.times(aDecimal(merma.costoUnitario))) : null,
      motivo: [causa, merma.motivo].filter(Boolean).join(': '),
      hizo: merma.usuario?.nombre ?? '',
      autorizo: '',
    };
  });
}

/**
 * Lo que salió del cajón sin ser una venta: los retiros (efectivo guardado aparte) y los gastos
 * pagados con el efectivo de la caja (el hielo, el gas, un mandado).
 * @param {TransaccionPrisma} tx
 * @param {Filtro} filtro
 * @returns {Promise<Movimiento[]>}
 */
async function retirosYGastos(tx, { inicio, fin }) {
  const movimientos = await tx.movimientoCaja.findMany({
    where: { tipo: { in: ['retiro', 'egreso'] }, creadoEn: { gte: inicio, lt: fin } },
    select: {
      tipo: true,
      monto: true,
      motivo: true,
      creadoEn: true,
      hechoPor: { select: { nombre: true } },
      autorizadoPor: { select: { nombre: true } },
    },
  });
  return movimientos.map((movimiento) => {
    const esRetiro = movimiento.tipo === 'retiro';
    return {
      fecha: movimiento.creadoEn,
      tipo: /** @type {const} */ (esRetiro ? 'Retiro' : 'Gasto'),
      detalle: esRetiro ? 'Efectivo guardado aparte' : 'Pagado con el efectivo de la caja',
      valor: pesos(movimiento.monto),
      motivo: movimiento.motivo ?? '',
      hizo: movimiento.hechoPor.nombre,
      autorizo: movimiento.autorizadoPor.nombre,
    };
  });
}
