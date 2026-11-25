// @ts-check
// Las etiquetas de la balanza de SuperZenda, leídas en la caja cuando no hay internet (con
// internet las lee el API, ver backend/src/modules/menu/etiquetasDeBalanza.js: deben coincidir).
// La etiqueta es un EAN-13 que empieza por 2: prefijo, el PLU del producto, el peso en gramos
// (5 dígitos) y el dígito de control. Cuántos dígitos usa el PLU lo configura cada negocio.
// Se prueban en tests/unit/balanza.test.js.
import { Decimal, aDecimal } from './dinero.js';
import { digitoDeControlEan13 } from './ean13.js';

/** Dígitos del peso en la etiqueta: hasta 99.999 gramos. */
const DIGITOS_PESO = 5;
/** Gramos de una libra. */
const GRAMOS_POR_LIBRA = '453.59237';

/**
 * El PLU como se guarda: sin ceros a la izquierda ("0042" → "42").
 * @param {string} plu
 */
export function normalizarPlu(plu) {
  return plu.replace(/^0+(?=\d)/, '');
}

/**
 * Lee una etiqueta de la balanza. Null si no es una etiqueta (no tiene 13 dígitos, no empieza
 * por 2 o el dígito de control no cuadra: se leyó mal).
 * @param {string} codigo
 * @param {number} digitosPlu Dígitos del PLU en las etiquetas del negocio (4 a 6).
 * @returns {{ plu: string, gramos: number } | null}
 */
export function leerEtiquetaDeBalanza(codigo, digitosPlu) {
  if (!/^2\d{12}$/.test(codigo)) return null;
  if (digitoDeControlEan13(codigo.slice(0, 12)) !== Number(codigo[12])) return null;
  const inicioPlu = 12 - DIGITOS_PESO - digitosPlu;
  return {
    plu: codigo.slice(inicioPlu, inicioPlu + digitosPlu),
    gramos: Number(codigo.slice(12 - DIGITOS_PESO, 12)),
  };
}

/**
 * Lo que pesa la etiqueta en la unidad del producto, con 3 decimales (redondeo bancario, como
 * el API). Null si el producto no
 * se vende por peso o la etiqueta no trae peso.
 * @param {number} gramos
 * @param {string} unidad
 * @returns {string | null}
 */
export function cantidadDeLaEtiqueta(gramos, unidad) {
  if (gramos <= 0) return null;
  const redondear = (/** @type {Decimal} */ valor) =>
    valor.toDecimalPlaces(3, Decimal.ROUND_HALF_EVEN).toFixed(3);
  if (unidad === 'kilogramo') return redondear(aDecimal(gramos).dividedBy(1000));
  if (unidad === 'gramo') return aDecimal(gramos).toFixed(3);
  if (unidad === 'libra') return redondear(aDecimal(gramos).dividedBy(GRAMOS_POR_LIBRA));
  return null;
}
