// @ts-check
// Movimientos de inventario: el kardex de cada producto.
//
// Regla: el stock de un producto siempre es la suma de sus movimientos.
// - Venta cobrada:   movimiento "venta" con cantidad negativa, enlazado al pedido.
// - Venta anulada:   movimiento "ajuste" con cantidad positiva, enlazado al mismo pedido.
// - Compra:          movimiento "compra" positivo (enlazado a la compra en SuperZenda).
// - Merma y conteo:  "merma" negativo y "conteo" con la diferencia contada (SuperZenda).
// Solo se mueven los productos con `controlaStock = true` (por ejemplo, bebidas embotelladas).
//
// Cada movimiento guarda el saldo que dejó, el costo de una unidad y quién lo hizo: con eso
// el kardex se lee sin recalcular nada.
//
// Se permite vender aunque el stock quede negativo: bloquear la venta en plena hora pico
// por un inventario desactualizado es peor. En ese caso se devuelve una advertencia.
import { sumar } from '../../lib/dinero.js';

/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('../../lib/dinero.js').ValorDecimal} ValorDecimal */

/**
 * @typedef {object} AdvertenciaStock
 * @property {string} productoId
 * @property {string} nombre
 * @property {string} stock Stock que quedó después de la venta (negativo).
 */

/**
 * @typedef {object} MovimientoDeStock
 * @property {string} tenantId
 * @property {string} productoId
 * @property {'venta' | 'compra' | 'ajuste' | 'merma' | 'conteo'} tipo
 * @property {ValorDecimal} cantidad Positiva si entra, negativa si sale.
 * @property {string} [pedidoId] Solo en las ventas y sus anulaciones.
 * @property {string} [compraId] Solo en las compras de SuperZenda.
 * @property {string} [usuarioId] Quién lo hizo.
 * @property {string} [motivo] El de un ajuste o la nota de una merma o un conteo.
 * @property {'vencido' | 'danado' | 'consumo_interno' | 'otro'} [causaMerma]
 * @property {ValorDecimal | string} [costoUnitario] El de la compra; si no llega, el del producto.
 */

/**
 * Descuenta del inventario los productos vendidos en un pedido.
 * Se llama al cobrar, dentro de la misma transacción.
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @param {string} pedidoId
 * @param {string} [usuarioId] Quien cobró.
 * @returns {Promise<AdvertenciaStock[]>} Productos que quedaron con stock negativo.
 */
export async function descontarInventarioPorVenta(tx, tenantId, pedidoId, usuarioId) {
  // 1. Ítems del pedido cuyos productos controlan inventario.
  const items = await tx.itemPedido.findMany({
    where: { pedidoId, producto: { controlaStock: true } },
    select: { productoId: true, cantidad: true },
  });

  // 2. Un movimiento por producto, aunque aparezca en varios ítems del pedido.
  /** @type {AdvertenciaStock[]} */
  const advertencias = [];
  for (const [productoId, cantidad] of agruparPorProducto(items)) {
    const producto = await moverStock(tx, {
      tenantId,
      productoId,
      pedidoId,
      usuarioId,
      tipo: 'venta',
      cantidad: cantidad.negated(),
    });

    if (producto.stock.isNegative()) {
      advertencias.push({ productoId, nombre: producto.nombre, stock: producto.stock.toString() });
    }
  }
  return advertencias;
}

/**
 * Devuelve al inventario lo que se descontó por la venta de un pedido que se anula.
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @param {string} pedidoId
 * @param {string} [usuarioId] Quien anuló.
 */
export async function devolverInventarioPorAnulacion(tx, tenantId, pedidoId, usuarioId) {
  // Se revierte exactamente lo que se descontó (no lo que diga hoy el pedido).
  const ventas = await tx.movimientoInventario.findMany({
    where: { pedidoId, tipo: 'venta' },
    select: { productoId: true, cantidad: true },
  });

  for (const [productoId, cantidad] of agruparPorProducto(ventas)) {
    await moverStock(tx, {
      tenantId,
      productoId,
      pedidoId,
      usuarioId,
      tipo: 'ajuste',
      cantidad: cantidad.negated(),
      motivo: 'Venta anulada',
    });
  }
}

/**
 * Actualiza el stock del producto y deja el movimiento en el kardex con el saldo que quedó.
 * @param {TransaccionPrisma} tx
 * @param {MovimientoDeStock} movimiento
 * @returns {Promise<{ nombre: string, stock: import('@prisma/client').Prisma.Decimal }>}
 */
export async function moverStock(tx, movimiento) {
  const { tenantId, productoId, tipo, cantidad } = movimiento;

  // 1. Primero el stock: `increment` suma en la base y bloquea la fila del producto hasta el
  //    final de la transacción, así dos ventas simultáneas no se pisan y el saldo es exacto.
  const producto = await tx.producto.update({
    where: { id: productoId },
    data: { stock: { increment: cantidad } },
    select: { nombre: true, stock: true, costo: true },
  });

  // 2. Luego el movimiento, con el saldo que dejó y el costo de una unidad.
  await tx.movimientoInventario.create({
    data: {
      tenantId,
      productoId,
      tipo,
      cantidad,
      pedidoId: movimiento.pedidoId,
      compraId: movimiento.compraId,
      usuarioId: movimiento.usuarioId,
      motivo: movimiento.motivo,
      causaMerma: movimiento.causaMerma,
      saldo: producto.stock,
      costoUnitario: movimiento.costoUnitario ?? producto.costo,
    },
  });

  return { nombre: producto.nombre, stock: producto.stock };
}

/**
 * Suma las cantidades por producto.
 * @param {{ productoId: string, cantidad: import('../../lib/dinero.js').ValorNumerico }[]} filas
 * @returns {Map<string, ValorDecimal>}
 */
function agruparPorProducto(filas) {
  /** @type {Map<string, import('../../lib/dinero.js').ValorNumerico[]>} */
  const cantidades = new Map();
  for (const { productoId, cantidad } of filas) {
    cantidades.set(productoId, [...(cantidades.get(productoId) ?? []), cantidad]);
  }
  return new Map([...cantidades].map(([productoId, lista]) => [productoId, sumar(lista)]));
}
