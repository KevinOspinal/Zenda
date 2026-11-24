// @ts-check
// Cálculo de las promociones de SuperZenda, sin base de datos (el frontend hace la misma cuenta
// en utils/promociones.js para mostrar el total en la caja; si no coinciden, el API responde
// TOTAL_CAMBIO y la caja se pone al día).
// - descuento: un porcentaje menos sobre lo que vale la línea.
// - lleve_pague: de cada N unidades, N − M salen gratis (solo productos por unidad).
// - precio_por_cantidad: desde cierta cantidad, cada unidad (o kilo) vale el precio de la
//   promoción.
// Los descuentos se redondean a pesos enteros. Si a un producto le aplican varias promociones,
// gana la que más descuenta (no se suman). Lo que se descuenta nunca pasa de lo que vale.
import { Decimal, aDecimal } from '../../lib/dinero.js';

/**
 * @typedef {object} DatosPromocion
 * @property {string} id
 * @property {string} productoId
 * @property {'descuento' | 'lleve_pague' | 'precio_por_cantidad'} tipo
 * @property {import('../../lib/dinero.js').ValorNumerico | null} [porcentaje]
 * @property {number | null} [lleve]
 * @property {number | null} [pague]
 * @property {import('../../lib/dinero.js').ValorNumerico | null} [cantidadMinima]
 * @property {import('../../lib/dinero.js').ValorNumerico | null} [precioPromocion]
 */

/**
 * @typedef {object} ProductoEnLaVenta
 * @property {import('../../lib/dinero.js').ValorNumerico} precio Precio unitario (o por kilo).
 * @property {import('../../lib/dinero.js').ValorNumerico} cantidad Toda la cantidad del producto.
 * @property {string} unidad 'unidad' o una unidad a granel.
 */

/** @param {Decimal} valor */
const aPesos = (valor) => valor.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

/**
 * Lo que descuenta una promoción a un producto de la venta (0 si no aplica).
 * @param {DatosPromocion} promocion
 * @param {ProductoEnLaVenta} producto
 * @returns {Decimal}
 */
export function descuentoDeLaPromocion(promocion, { precio, cantidad, unidad }) {
  const valorUnitario = aDecimal(precio);
  const cuantos = aDecimal(cantidad);
  const valorDeLaLinea = valorUnitario.times(cuantos);
  let descuento = new Decimal(0);

  if (promocion.tipo === 'descuento' && promocion.porcentaje) {
    descuento = aPesos(valorDeLaLinea.times(promocion.porcentaje).dividedBy(100));
  }
  if (promocion.tipo === 'lleve_pague' && promocion.lleve && promocion.pague) {
    // Solo por unidades: "lleve 3 pague 2" no tiene sentido en kilos.
    if (unidad === 'unidad') {
      const grupos = cuantos.dividedToIntegerBy(promocion.lleve);
      descuento = grupos.times(promocion.lleve - promocion.pague).times(valorUnitario);
    }
  }
  if (
    promocion.tipo === 'precio_por_cantidad' &&
    promocion.cantidadMinima &&
    promocion.precioPromocion &&
    cuantos.greaterThanOrEqualTo(promocion.cantidadMinima)
  ) {
    const rebaja = valorUnitario.minus(promocion.precioPromocion);
    if (rebaja.greaterThan(0)) descuento = aPesos(rebaja.times(cuantos));
  }
  return Decimal.min(Decimal.max(descuento, 0), aPesos(valorDeLaLinea));
}

/**
 * La promoción que más le descuenta a un producto, o null si ninguna le aplica.
 * @template {DatosPromocion} P
 * @param {P[]} promociones Las vigentes de ese producto.
 * @param {ProductoEnLaVenta} producto
 * @returns {{ promocion: P, descuento: Decimal } | null}
 */
export function mejorPromocion(promociones, producto) {
  /** @type {{ promocion: P, descuento: Decimal } | null} */
  let mejor = null;
  for (const promocion of promociones) {
    const descuento = descuentoDeLaPromocion(promocion, producto);
    if (descuento.greaterThan(0) && (!mejor || descuento.greaterThan(mejor.descuento))) {
      mejor = { promocion, descuento };
    }
  }
  return mejor;
}
