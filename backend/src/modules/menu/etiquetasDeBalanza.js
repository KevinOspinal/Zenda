// @ts-check
// Etiquetas de la balanza (SuperZenda). La balanza de fruver o de carnicería imprime una
// etiqueta con un código EAN-13 que empieza por 2. Lleva el PLU del producto y su peso en
// gramos. Con un PLU de 5 dígitos:
//
//   2 X   P P P P P   G G G G G   C
//   ───   ─────────   ─────────   ─
//   prefijo   PLU       gramos    dígito de control
//
// El prefijo ocupa lo que no usa el PLU: con un PLU de 4 dígitos el prefijo es de 3 y con uno de
// 6 es de 1. Cuántos dígitos usa el PLU lo configura cada negocio (depende de su balanza).
//
// Por ahora solo se lee el peso. Las balanzas que imprimen el precio en vez del peso quedan para
// cuando se sepa cuál usa el cliente.
import { aDecimal, redondear } from '../../lib/dinero.js';

/** Dígitos del peso en la etiqueta: hasta 99.999 gramos. */
const DIGITOS_PESO = 5;
/** Gramos de una libra. */
const GRAMOS_POR_LIBRA = '453.59237';

/**
 * Dígito de control de un EAN-13 a partir de sus primeros 12 dígitos: los de posición par
 * (contando desde 1) pesan 3 y los impares 1.
 * @param {string} doceDigitos
 * @returns {number}
 */
export function digitoDeControlEan13(doceDigitos) {
  const suma = [...doceDigitos].reduce(
    (total, digito, indice) => total + Number(digito) * (indice % 2 === 0 ? 1 : 3),
    0,
  );
  return (10 - (suma % 10)) % 10;
}

/**
 * Lee una etiqueta de la balanza. Devuelve null si el código no es una etiqueta: no tiene 13
 * dígitos, no empieza por 2 o su dígito de control no cuadra (se leyó mal).
 * @param {string} codigo
 * @param {number} digitosPlu Dígitos del PLU en las etiquetas del negocio (4 a 6).
 * @returns {{ plu: string, gramos: number } | null} El PLU tal como está en la etiqueta (con
 *   ceros a la izquierda) y el peso en gramos.
 */
export function leerEtiquetaDeBalanza(codigo, digitosPlu) {
  if (!/^2\d{12}$/.test(codigo)) return null;
  if (digitoDeControlEan13(codigo.slice(0, 12)) !== Number(codigo[12])) return null;

  const inicioPlu = 12 - DIGITOS_PESO - digitosPlu;
  const plu = codigo.slice(inicioPlu, inicioPlu + digitosPlu);
  const gramos = Number(codigo.slice(12 - DIGITOS_PESO, 12));
  return { plu, gramos };
}

/**
 * Lo que pesa la etiqueta en la unidad en que se vende el producto, con 3 decimales (como las
 * cantidades de los pedidos). null si el producto no se vende por peso o la etiqueta no trae peso.
 * @param {number} gramos
 * @param {'unidad' | 'kilogramo' | 'gramo' | 'libra' | 'litro'} unidad
 * @returns {string | null}
 */
export function cantidadDeLaEtiqueta(gramos, unidad) {
  if (gramos <= 0) return null;
  if (unidad === 'kilogramo') return redondear(aDecimal(gramos).dividedBy(1000), 3).toFixed(3);
  if (unidad === 'gramo') return aDecimal(gramos).toFixed(3);
  if (unidad === 'libra') {
    return redondear(aDecimal(gramos).dividedBy(GRAMOS_POR_LIBRA), 3).toFixed(3);
  }
  return null;
}
