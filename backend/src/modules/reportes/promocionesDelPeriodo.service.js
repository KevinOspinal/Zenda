// @ts-check
// Las promociones en los reportes: cuánto se descontó con cada una en el periodo y en cuántas
// cuentas se usó. Así el dueño sabe si una promoción (la hora feliz, un 2x1) le sirve.
//
// Reglas:
// - Cuenta los pedidos pagados del periodo, como los demás reportes (un pedido cuenta el día en
//   que se cobró). Los anulados no suman.
// - El descuento es el que quedó en cada plato o producto al cobrar. Las ventas de los demás
//   reportes ya lo traen restado: este reporte es el detalle, no se resta otra vez.
// - Lo devuelto después (SuperZenda) no cambia lo que se descontó al vender.
// - Una promoción que se borró sigue contando, con el nombre "Promoción borrada" y su producto.
import { aDecimal, redondearMonto, sumar } from '../../lib/dinero.js';
import { rangoDeDias } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/dinero.js').ValorNumerico} ValorNumerico */

/** El nombre de una promoción que ya no existe (sus ventas conservan el descuento). */
export const PROMOCION_BORRADA = 'Promoción borrada';

/**
 * Lo descontado con cada promoción en el periodo, de la que más descontó a la que menos, y el
 * total con las cuentas (pedidos o ventas) que tuvieron alguna.
 * @param {DatosSesion} sesion
 * @param {{ desde: string, hasta: string }} rango
 */
export function obtenerPromocionesDelPeriodo(sesion, rango) {
  const { inicio, fin } = rangoDeDias(rango.desde, rango.hasta);
  const { tenantId } = sesion;

  return conNegocio(tenantId, async (tx) => {
    // 1. Por promoción (las borradas, por producto): en cuántas cuentas y cuánto descontó.
    /** @type {{ promocionId: string | null, promocion: string | null, producto: string,
     *   cuentas: number, descuento: ValorNumerico }[]} */
    const filas = await tx.$queryRaw`
      SELECT it.promocion_id AS "promocionId", po.nombre AS promocion, pr.nombre AS producto,
             count(DISTINCT pe.id)::int AS cuentas, sum(it.descuento) AS descuento
      FROM items_pedido it
      JOIN pedidos pe        ON pe.id = it.pedido_id
      JOIN productos pr      ON pr.id = it.producto_id
      LEFT JOIN promociones po ON po.id = it.promocion_id
      WHERE pe.tenant_id = ${tenantId}::uuid AND pe.estado = 'pagado'
        AND pe.cerrado_en >= ${inicio} AND pe.cerrado_en < ${fin}
        AND it.descuento > 0
      GROUP BY it.promocion_id, po.nombre, pr.id, pr.nombre
      ORDER BY descuento DESC, cuentas DESC, producto`;

    // 2. Las cuentas que tuvieron alguna promoción (una cuenta con dos promociones cuenta una vez).
    /** @type {{ cuentas: number }[]} */
    const [{ cuentas }] = await tx.$queryRaw`
      SELECT count(DISTINCT pe.id)::int AS cuentas
      FROM items_pedido it
      JOIN pedidos pe ON pe.id = it.pedido_id
      WHERE pe.tenant_id = ${tenantId}::uuid AND pe.estado = 'pagado'
        AND pe.cerrado_en >= ${inicio} AND pe.cerrado_en < ${fin}
        AND it.descuento > 0`;

    return {
      rango,
      total: redondearMonto(sumar(filas.map((fila) => fila.descuento))).toFixed(2),
      cuentas,
      promociones: filas.map((fila) => ({
        promocionId: fila.promocionId,
        nombre: fila.promocion ?? PROMOCION_BORRADA,
        producto: fila.producto,
        cuentas: fila.cuentas,
        descuento: redondearMonto(aDecimal(fila.descuento)).toFixed(2),
      })),
    };
  });
}
