// @ts-check
// Margen de ganancia de un supermercado (SuperZenda): cuánto se vendió de cada producto, cuánto
// le costó al negocio y cuánto quedó.
//
// Reglas:
// - Cuenta lo vendido en los pedidos pagados del periodo, como los demás reportes, menos lo
//   devuelto en el periodo: su venta y su costo salen del margen. Si llegó dañado, la pérdida
//   está en las mermas del inventario, no aquí.
// - La venta es sin impuestos: el impuesto que se cobra es de la DIAN, no del negocio.
// - El costo es el que tenía el producto al venderse (se copia en cada ítem). Las ventas de un
//   producto sin costo no entran en el margen: se muestran aparte para completarlo.
// - Pendiente con el contador: si el costo trae IVA que el negocio puede descontar, este
//   margen queda por debajo del real (es la cuenta prudente).
import { aDecimal, redondearMonto, sumar } from '../../lib/dinero.js';
import { rangoDeDias } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/dinero.js').ValorNumerico} ValorNumerico */

/**
 * Margen del periodo, en total y por producto (del que más ganancia dejó al que menos).
 * @param {DatosSesion} sesion
 * @param {{ desde: string, hasta: string }} rango
 */
export function obtenerMargen(sesion, rango) {
  const { inicio, fin } = rangoDeDias(rango.desde, rango.hasta);
  const { tenantId } = sesion;

  return conNegocio(tenantId, async (tx) => {
    // 1. Por producto: la venta sin impuesto de cada línea, separando las que tenían costo. Lo
    //    devuelto entra en negativo con el costo y la tasa de la línea vendida.
    /** @type {{ productoId: string, producto: string, categoria: string,
     *   cantidad: ValorNumerico, ventas: ValorNumerico, ventasConCosto: ValorNumerico,
     *   costo: ValorNumerico, lineasSinCosto: number }[]} */
    const filas = await tx.$queryRaw`
      WITH lineas AS (
        SELECT it.producto_id, it.cantidad, it.costo_unitario,
               (it.precio_unitario * it.cantidad - it.descuento) / (1 + it.tasa_impuesto / 100) AS venta
        FROM items_pedido it
        JOIN pedidos pe ON pe.id = it.pedido_id
        WHERE pe.tenant_id = ${tenantId}::uuid AND pe.estado = 'pagado'
          AND pe.cerrado_en >= ${inicio} AND pe.cerrado_en < ${fin}
        UNION ALL
        SELECT idv.producto_id, -idv.cantidad, it.costo_unitario,
               -idv.valor / (1 + it.tasa_impuesto / 100) AS venta
        FROM items_devolucion idv
        JOIN devoluciones de ON de.id = idv.devolucion_id
        JOIN items_pedido it ON it.id = idv.item_pedido_id
        WHERE de.tenant_id = ${tenantId}::uuid
          AND de.creado_en >= ${inicio} AND de.creado_en < ${fin}
      )
      SELECT pr.id AS "productoId", pr.nombre AS producto, ca.nombre AS categoria,
             sum(li.cantidad) AS cantidad,
             sum(li.venta) AS ventas,
             coalesce(sum(li.venta) FILTER (WHERE li.costo_unitario IS NOT NULL), 0)
               AS "ventasConCosto",
             coalesce(sum(li.costo_unitario * li.cantidad), 0) AS costo,
             (count(*) FILTER (WHERE li.costo_unitario IS NULL))::int AS "lineasSinCosto"
      FROM lineas li
      JOIN productos pr  ON pr.id = li.producto_id
      JOIN categorias ca ON ca.id = pr.categoria_id
      GROUP BY pr.id, pr.nombre, ca.nombre
      HAVING sum(li.cantidad) <> 0 OR sum(li.venta) <> 0`;

    // 2. Cada producto con su margen (null si nunca tuvo costo en el periodo).
    const productos = filas
      .map((fila) => {
        const ventasConCosto = aDecimal(fila.ventasConCosto);
        const conCosto = ventasConCosto.greaterThan(0);
        const margen = ventasConCosto.minus(fila.costo);
        return {
          productoId: fila.productoId,
          producto: fila.producto,
          categoria: fila.categoria,
          cantidad: aDecimal(fila.cantidad).toString(),
          ventas: redondearMonto(fila.ventas).toFixed(2),
          costo: conCosto ? redondearMonto(fila.costo).toFixed(2) : null,
          margen: conCosto ? redondearMonto(margen).toFixed(2) : null,
          margenPorcentaje: conCosto ? porcentaje(margen, ventasConCosto) : null,
          // Algunas ventas del producto fueron sin costo: su margen está incompleto.
          incompleto: fila.lineasSinCosto > 0,
          _margen: conCosto ? margen : null,
        };
      })
      .sort(
        (a, b) =>
          // Primero los que tienen margen, del mayor al menor; luego los que no, por nombre.
          Number(b._margen !== null) - Number(a._margen !== null) ||
          (a._margen && b._margen ? b._margen.comparedTo(a._margen) : 0) ||
          a.producto.localeCompare(b.producto, 'es'),
      )
      .map(({ _margen, ...producto }) => producto);

    // 3. Los totales: el margen solo con lo que tenía costo.
    const ventas = sumar(filas.map((fila) => fila.ventas));
    const ventasConCosto = sumar(filas.map((fila) => fila.ventasConCosto));
    const costo = sumar(filas.map((fila) => fila.costo));
    const margen = ventasConCosto.minus(costo);

    return {
      rango,
      ventas: redondearMonto(ventas).toFixed(2),
      ventasConCosto: redondearMonto(ventasConCosto).toFixed(2),
      costo: redondearMonto(costo).toFixed(2),
      margen: redondearMonto(margen).toFixed(2),
      margenPorcentaje: porcentaje(margen, ventasConCosto),
      // Lo vendido sin costo, que no entra en el margen.
      sinCosto: {
        productos: productos.filter((producto) => producto.incompleto).length,
        ventas: redondearMonto(ventas.minus(ventasConCosto)).toFixed(2),
      },
      productos,
    };
  });
}

/**
 * Porcentaje que representa una parte del total, con 2 decimales. "0.00" si el total es cero.
 * @param {ValorNumerico} parte
 * @param {ValorNumerico} total
 */
function porcentaje(parte, total) {
  const base = aDecimal(total);
  if (base.isZero()) return '0.00';
  return redondearMonto(aDecimal(parte).dividedBy(base).times(100)).toFixed(2);
}
