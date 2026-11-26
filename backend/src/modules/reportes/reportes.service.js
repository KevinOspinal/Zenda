// @ts-check
// Reportes de ventas: resumen del periodo, ventas por producto, por opción (adiciones,
// término...) y por método de pago.
//
// Reglas:
// - Una venta cuenta en el día y la hora en que se cobró (`cerrado_en`), en hora de Colombia.
// - Solo cuentan los pedidos pagados. Los anulados se muestran aparte en el resumen.
// - Las ventas son netas: las devoluciones (SuperZenda) restan en el día y la hora en que se
//   hicieron (`devoluciones.creado_en`), aunque la compra sea de otro día. Es la misma regla
//   del turno de la caja. El número de ventas no cambia: una devolución no deshace la venta.
// - Las sumas se hacen en PostgreSQL dentro de `conNegocio`: RLS también aplica a estas
//   consultas. El filtro explícito por tenant_id además aprovecha el índice (tenant_id, cerrado_en).
import { Decimal, aDecimal, redondearMonto, sumar } from '../../lib/dinero.js';
import { ZONA_HORARIA, rangoDeDias } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';
import { tipoDelNegocio } from '../negocios/nichoDelNegocio.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/dinero.js').ValorNumerico} ValorNumerico */
/** @typedef {{ desde: string, hasta: string }} Rango */

/** Métodos de pago, en el orden en que se muestran. */
const METODOS_PAGO = /** @type {const} */ ([
  'efectivo',
  'tarjeta',
  'transferencia',
  'otro',
  'puntos',
]);

/** Tipos y orígenes de pedido, en el orden en que se muestran. */
const TIPOS_PEDIDO = /** @type {const} */ (['mesa', 'mostrador', 'domicilio']);
const ORIGENES_PEDIDO = /** @type {const} */ (['local', 'whatsapp', 'telefono', 'otro']);

/**
 * Completa una agrupación con todos los valores posibles, en su orden y con cero los que no
 * tuvieron ventas, para que la pantalla siempre muestre la misma lista. Al total de cada grupo
 * le resta lo devuelto de ese grupo.
 * @param {ReadonlyArray<string>} valores
 * @param {{ clave: string, ventas: number, total: ValorNumerico }[]} filas
 * @param {{ clave: string, total: ValorNumerico }[]} [devueltas]
 */
function completarGrupos(valores, filas, devueltas = []) {
  return valores.map((valor) => {
    const fila = filas.find((f) => f.clave === valor);
    const devuelta = devueltas.find((f) => f.clave === valor);
    return {
      clave: valor,
      ventas: fila?.ventas ?? 0,
      total: aDecimal(fila?.total ?? 0)
        .minus(aDecimal(devuelta?.total ?? 0))
        .toFixed(2),
    };
  });
}

/**
 * Resta lo devuelto a las ventas de cada hora o de cada día. Si en un momento solo hubo
 * devoluciones, aparece con cero ventas y el total en negativo.
 * @param {Record<string, any>[]} filas Con `ventas`, `total` y el campo de la hora o el día.
 * @param {Record<string, any>[]} devueltas Con `total` y el mismo campo.
 * @param {string} campo `hora` o `fecha`.
 * @returns {Record<string, any>[]}
 */
function restarDevoluciones(filas, devueltas, campo) {
  const porClave = new Map(
    filas.map((fila) => [fila[campo], { ...fila, total: aDecimal(fila.total) }]),
  );
  for (const devuelta of devueltas) {
    const fila = porClave.get(devuelta[campo]) ?? {
      [campo]: devuelta[campo],
      ventas: 0,
      total: new Decimal(0),
    };
    fila.total = fila.total.minus(aDecimal(devuelta.total));
    porClave.set(devuelta[campo], fila);
  }
  return [...porClave.values()]
    .sort((a, b) => (a[campo] < b[campo] ? -1 : 1))
    .map((fila) => ({ ...fila, total: fila.total.toFixed(2) }));
}

/**
 * Resumen del periodo: totales, ticket promedio, anulaciones, devoluciones, ventas por hora y
 * por día, y por tipo de pedido (mesa, mostrador, domicilio) y por origen (local, WhatsApp,
 * teléfono, otro). Todo con las ventas netas (menos las devoluciones).
 * @param {DatosSesion} sesion
 * @param {Rango} rango
 */
export function obtenerResumen(sesion, rango) {
  const { inicio, fin } = rangoDeDias(rango.desde, rango.hasta);
  const { tenantId } = sesion;

  return conNegocio(tenantId, async (tx) => {
    // 1. Totales de las ventas pagadas.
    /** @type {{ ventas: number, total: ValorNumerico, subtotal: ValorNumerico,
     *   impuestos: ValorNumerico, ajuste: ValorNumerico, propinas: ValorNumerico }[]} */
    const [totales] = await tx.$queryRaw`
      SELECT count(*)::int                      AS ventas,
             coalesce(sum(total), 0)           AS total,
             coalesce(sum(subtotal), 0)        AS subtotal,
             coalesce(sum(impuestos), 0)       AS impuestos,
             coalesce(sum(ajuste_redondeo), 0) AS ajuste,
             coalesce(sum(propina), 0)         AS propinas
      FROM pedidos
      WHERE tenant_id = ${tenantId}::uuid AND estado = 'pagado'
        AND cerrado_en >= ${inicio} AND cerrado_en < ${fin}`;

    // 2. Anulaciones del periodo (no suman a las ventas).
    /** @type {{ cantidad: number, total: ValorNumerico }[]} */
    const [anulaciones] = await tx.$queryRaw`
      SELECT count(*)::int AS cantidad, coalesce(sum(total), 0) AS total
      FROM pedidos
      WHERE tenant_id = ${tenantId}::uuid AND estado = 'anulado'
        AND cerrado_en >= ${inicio} AND cerrado_en < ${fin}`;

    // 3. Devoluciones del periodo (SuperZenda): cuántas, lo que valían y su base sin impuesto
    //    (con la tasa de cada línea vendida), para restarlas de las ventas.
    /** @type {{ cantidad: number, total: ValorNumerico, base: ValorNumerico }[]} */
    const [devueltas] = await tx.$queryRaw`
      SELECT count(DISTINCT de.id)::int AS cantidad,
             coalesce(sum(idv.valor), 0) AS total,
             coalesce(sum(idv.valor / (1 + it.tasa_impuesto / 100)), 0) AS base
      FROM devoluciones de
      JOIN items_devolucion idv ON idv.devolucion_id = de.id
      JOIN items_pedido it      ON it.id = idv.item_pedido_id
      WHERE de.tenant_id = ${tenantId}::uuid
        AND de.creado_en >= ${inicio} AND de.creado_en < ${fin}`;
    /** @type {{ hora: number, total: ValorNumerico }[]} */
    const devueltasPorHora = await tx.$queryRaw`
      SELECT extract(hour FROM creado_en AT TIME ZONE ${ZONA_HORARIA})::int AS hora,
             sum(valor) AS total
      FROM devoluciones
      WHERE tenant_id = ${tenantId}::uuid AND creado_en >= ${inicio} AND creado_en < ${fin}
      GROUP BY 1`;
    /** @type {{ fecha: string, total: ValorNumerico }[]} */
    const devueltasPorDia = await tx.$queryRaw`
      SELECT to_char(creado_en AT TIME ZONE ${ZONA_HORARIA}, 'YYYY-MM-DD') AS fecha,
             sum(valor) AS total
      FROM devoluciones
      WHERE tenant_id = ${tenantId}::uuid AND creado_en >= ${inicio} AND creado_en < ${fin}
      GROUP BY 1`;
    // Por tipo y origen, los de la venta de donde salieron los productos.
    /** @type {{ clave: string, total: ValorNumerico }[]} */
    const devueltasPorTipo = await tx.$queryRaw`
      SELECT pe.tipo::text AS clave, sum(de.valor) AS total
      FROM devoluciones de
      JOIN pedidos pe ON pe.id = de.pedido_id
      WHERE de.tenant_id = ${tenantId}::uuid
        AND de.creado_en >= ${inicio} AND de.creado_en < ${fin}
      GROUP BY 1`;
    /** @type {{ clave: string, total: ValorNumerico }[]} */
    const devueltasPorOrigen = await tx.$queryRaw`
      SELECT pe.origen::text AS clave, sum(de.valor) AS total
      FROM devoluciones de
      JOIN pedidos pe ON pe.id = de.pedido_id
      WHERE de.tenant_id = ${tenantId}::uuid
        AND de.creado_en >= ${inicio} AND de.creado_en < ${fin}
      GROUP BY 1`;

    // 4. Ventas por hora del día (0 a 23, hora de Colombia): muestra la hora pico.
    /** @type {{ hora: number, ventas: number, total: ValorNumerico }[]} */
    const porHora = await tx.$queryRaw`
      SELECT extract(hour FROM cerrado_en AT TIME ZONE ${ZONA_HORARIA})::int AS hora,
             count(*)::int AS ventas, sum(total) AS total
      FROM pedidos
      WHERE tenant_id = ${tenantId}::uuid AND estado = 'pagado'
        AND cerrado_en >= ${inicio} AND cerrado_en < ${fin}
      GROUP BY 1 ORDER BY 1`;

    // 5. Ventas por día (útil cuando el rango tiene varios días).
    /** @type {{ fecha: string, ventas: number, total: ValorNumerico }[]} */
    const porDia = await tx.$queryRaw`
      SELECT to_char(cerrado_en AT TIME ZONE ${ZONA_HORARIA}, 'YYYY-MM-DD') AS fecha,
             count(*)::int AS ventas, sum(total) AS total
      FROM pedidos
      WHERE tenant_id = ${tenantId}::uuid AND estado = 'pagado'
        AND cerrado_en >= ${inicio} AND cerrado_en < ${fin}
      GROUP BY 1 ORDER BY 1`;

    // 6. Ventas por tipo de pedido y por origen: cuánto vende cada canal.
    /** @type {{ clave: string, ventas: number, total: ValorNumerico }[]} */
    const porTipo = await tx.$queryRaw`
      SELECT tipo::text AS clave, count(*)::int AS ventas, sum(total) AS total
      FROM pedidos
      WHERE tenant_id = ${tenantId}::uuid AND estado = 'pagado'
        AND cerrado_en >= ${inicio} AND cerrado_en < ${fin}
      GROUP BY 1`;
    /** @type {{ clave: string, ventas: number, total: ValorNumerico }[]} */
    const porOrigen = await tx.$queryRaw`
      SELECT origen::text AS clave, count(*)::int AS ventas, sum(total) AS total
      FROM pedidos
      WHERE tenant_id = ${tenantId}::uuid AND estado = 'pagado'
        AND cerrado_en >= ${inicio} AND cerrado_en < ${fin}
      GROUP BY 1`;

    // 7. Ventas netas: lo cobrado menos lo devuelto, también en la base y el impuesto. El ticket
    //    promedio es de cada venta tal como se cobró (lo que gasta un cliente en una compra).
    const ventasBrutas = aDecimal(totales.total);
    const devuelto = aDecimal(devueltas.total);
    const baseDevuelta = redondearMonto(devueltas.base);
    const ticketPromedio =
      totales.ventas > 0 ? redondearMonto(ventasBrutas.dividedBy(totales.ventas)) : new Decimal(0);

    return {
      rango,
      ventas: totales.ventas,
      total: ventasBrutas.minus(devuelto).toFixed(2),
      ventasBrutas: ventasBrutas.toFixed(2),
      subtotal: aDecimal(totales.subtotal).minus(baseDevuelta).toFixed(2),
      impuestos: aDecimal(totales.impuestos).minus(devuelto.minus(baseDevuelta)).toFixed(2),
      ajusteRedondeo: aDecimal(totales.ajuste).toFixed(2),
      // Las propinas no son ventas del negocio: van aparte y no suman al total.
      propinas: aDecimal(totales.propinas).toFixed(2),
      ticketPromedio: ticketPromedio.toFixed(2),
      anulaciones: {
        cantidad: anulaciones.cantidad,
        total: aDecimal(anulaciones.total).toFixed(2),
      },
      devoluciones: { cantidad: devueltas.cantidad, total: devuelto.toFixed(2) },
      porHora: restarDevoluciones(porHora, devueltasPorHora, 'hora'),
      porDia: restarDevoluciones(porDia, devueltasPorDia, 'fecha'),
      porTipo: completarGrupos(TIPOS_PEDIDO, porTipo, devueltasPorTipo).map(
        ({ clave, ...fila }) => ({ tipo: clave, ...fila }),
      ),
      porOrigen: completarGrupos(ORIGENES_PEDIDO, porOrigen, devueltasPorOrigen).map(
        ({ clave, ...fila }) => ({ origen: clave, ...fila }),
      ),
    };
  });
}

/**
 * Ranking de productos vendidos en el periodo, del que más vendió al que menos. Lo devuelto en
 * el periodo resta en la cantidad y el total de cada producto.
 * @param {DatosSesion} sesion
 * @param {Rango} rango
 */
export function obtenerVentasPorProducto(sesion, rango) {
  const { inicio, fin } = rangoDeDias(rango.desde, rango.hasta);
  const { tenantId } = sesion;

  return conNegocio(tenantId, async (tx) => {
    // El valor de cada línea es precio × cantidad con el precio del momento de la venta. Lo
    // devuelto entra en negativo, con lo que valía (lo que el cliente pagó por eso). Un producto
    // que se vendió y se devolvió completo no aparece.
    /** @type {{ productoId: string, producto: string, categoria: string,
     *   cantidad: ValorNumerico, total: ValorNumerico }[]} */
    const filas = await tx.$queryRaw`
      WITH lineas AS (
        SELECT it.producto_id, it.cantidad,
               it.precio_unitario * it.cantidad - it.descuento AS total
        FROM items_pedido it
        JOIN pedidos pe ON pe.id = it.pedido_id
        WHERE pe.tenant_id = ${tenantId}::uuid AND pe.estado = 'pagado'
          AND pe.cerrado_en >= ${inicio} AND pe.cerrado_en < ${fin}
        UNION ALL
        SELECT idv.producto_id, -idv.cantidad, -idv.valor
        FROM items_devolucion idv
        JOIN devoluciones de ON de.id = idv.devolucion_id
        WHERE de.tenant_id = ${tenantId}::uuid
          AND de.creado_en >= ${inicio} AND de.creado_en < ${fin}
      )
      SELECT pr.id AS "productoId", pr.nombre AS producto, ca.nombre AS categoria,
             sum(li.cantidad) AS cantidad,
             sum(li.total) AS total
      FROM lineas li
      JOIN productos pr  ON pr.id = li.producto_id
      JOIN categorias ca ON ca.id = pr.categoria_id
      GROUP BY pr.id, pr.nombre, ca.nombre
      HAVING sum(li.cantidad) <> 0 OR sum(li.total) <> 0
      ORDER BY total DESC, pr.nombre`;

    const totalGeneral = sumar(filas.map((fila) => fila.total));

    return {
      rango,
      total: redondearMonto(totalGeneral).toFixed(2),
      productos: filas.map((fila) => ({
        productoId: fila.productoId,
        producto: fila.producto,
        categoria: fila.categoria,
        cantidad: aDecimal(fila.cantidad).toString(),
        total: redondearMonto(fila.total).toFixed(2),
        participacion: porcentaje(fila.total, totalGeneral),
      })),
    };
  });
}

/**
 * Opciones vendidas en el periodo (adiciones, término, lo que se quitó...), de la que más
 * dinero dejó a la que menos y, entre las que no cuestan, de la más pedida a la menos.
 *
 * Se agrupan por el grupo y el nombre con que se vendieron (la copia del pedido): así cuentan
 * aunque después se hayan cambiado o borrado del menú. Su valor ya está incluido en las ventas
 * de cada producto: este reporte es el detalle, no se suma aparte.
 * @param {DatosSesion} sesion
 * @param {Rango} rango
 */
export function obtenerVentasPorOpcion(sesion, rango) {
  const { inicio, fin } = rangoDeDias(rango.desde, rango.hasta);
  const { tenantId } = sesion;

  return conNegocio(tenantId, async (tx) => {
    // Cada opción se vendió tantas veces como unidades tuvo su plato.
    /** @type {{ grupo: string, nombre: string, cantidad: ValorNumerico,
     *   total: ValorNumerico }[]} */
    const filas = await tx.$queryRaw`
      SELECT io.grupo, io.nombre,
             sum(it.cantidad) AS cantidad,
             sum(io.precio_extra * it.cantidad) AS total
      FROM items_pedido_opciones io
      JOIN items_pedido it ON it.id = io.item_id
      JOIN pedidos pe      ON pe.id = it.pedido_id
      WHERE pe.tenant_id = ${tenantId}::uuid AND pe.estado = 'pagado'
        AND pe.cerrado_en >= ${inicio} AND pe.cerrado_en < ${fin}
      GROUP BY io.grupo, io.nombre
      ORDER BY total DESC, cantidad DESC, io.nombre`;

    return {
      rango,
      total: redondearMonto(sumar(filas.map((fila) => fila.total))).toFixed(2),
      opciones: filas.map((fila) => ({
        grupo: fila.grupo,
        nombre: fila.nombre,
        cantidad: aDecimal(fila.cantidad).toString(),
        total: redondearMonto(fila.total).toFixed(2),
      })),
    };
  });
}

/**
 * Lo cobrado con cada método de pago en el periodo. Siempre trae los 4 métodos.
 * Incluye las propinas, porque el cliente las paga junto con la cuenta. Las devoluciones
 * restan por donde salió el dinero: el efectivo del cajón y, lo que se había pagado con puntos,
 * de los puntos.
 * @param {DatosSesion} sesion
 * @param {Rango} rango
 */
export function obtenerVentasPorMetodoPago(sesion, rango) {
  const { inicio, fin } = rangoDeDias(rango.desde, rango.hasta);
  const { tenantId } = sesion;

  return conNegocio(tenantId, async (tx) => {
    /** @type {{ metodo: string, pagos: number, total: ValorNumerico }[]} */
    const filas = await tx.$queryRaw`
      SELECT pa.metodo::text AS metodo, count(*)::int AS pagos, sum(pa.monto) AS total
      FROM pagos pa
      JOIN pedidos pe ON pe.id = pa.pedido_id
      WHERE pe.tenant_id = ${tenantId}::uuid AND pe.estado = 'pagado'
        AND pe.cerrado_en >= ${inicio} AND pe.cerrado_en < ${fin}
      GROUP BY 1`;
    /** @type {{ efectivo: ValorNumerico, puntos: ValorNumerico }[]} */
    const [devueltas] = await tx.$queryRaw`
      SELECT coalesce(sum(efectivo), 0) AS efectivo, coalesce(sum(valor - efectivo), 0) AS puntos
      FROM devoluciones
      WHERE tenant_id = ${tenantId}::uuid AND creado_en >= ${inicio} AND creado_en < ${fin}`;
    /** @param {string} metodo */
    const devueltoPor = (metodo) =>
      aDecimal(metodo === 'efectivo' || metodo === 'puntos' ? devueltas[metodo] : 0);
    /** @param {string} metodo */
    const totalDe = (metodo) =>
      aDecimal(filas.find((f) => f.metodo === metodo)?.total ?? 0).minus(devueltoPor(metodo));

    const totalGeneral = sumar(METODOS_PAGO.map(totalDe));
    // Pagar con puntos es de SuperZenda: un restaurante no lo ve.
    const metodos =
      (await tipoDelNegocio(tx, tenantId)) === 'supermercado'
        ? METODOS_PAGO
        : METODOS_PAGO.filter((metodo) => metodo !== 'puntos');

    return {
      rango,
      total: totalGeneral.toFixed(2),
      metodos: metodos.map((metodo) => {
        const fila = filas.find((f) => f.metodo === metodo);
        const total = totalDe(metodo);
        return {
          metodo,
          pagos: fila?.pagos ?? 0,
          total: total.toFixed(2),
          participacion: porcentaje(total, totalGeneral),
        };
      }),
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
