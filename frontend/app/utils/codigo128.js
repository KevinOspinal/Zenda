// @ts-check
// Código de barras Code 128 para las etiquetas de góndola: lo leen todos los lectores de la
// caja, sirve para cualquier código (EAN de 13 dígitos, PLU de la balanza o letras) y se dibuja
// con barras en SVG, sin librerías.
// - Solo dígitos y en cantidad par: juego C (dos dígitos por símbolo, el más corto).
// - Solo dígitos, 5 o más y en cantidad impar: juego C y el último dígito en juego B.
// - Lo demás: juego B (un carácter por símbolo).
// Cada símbolo son 3 barras y 3 espacios con anchos de 1 a 4 módulos (11 módulos en total); la
// parada tiene una barra más (13 módulos). Antes de la parada va el símbolo de control: la suma
// de cada valor por su posición, módulo 103.

/** Anchos (barra, espacio, barra...) de cada valor de Code 128, del 0 al 106. */
const PATRONES = [
  '212222',
  '222122',
  '222221',
  '121223',
  '121322',
  '131222',
  '122213',
  '122312',
  '132212',
  '221213',
  '221312',
  '231212',
  '112232',
  '122132',
  '122231',
  '113222',
  '123122',
  '123221',
  '223211',
  '221132',
  '221231',
  '213212',
  '223112',
  '312131',
  '311222',
  '321122',
  '321221',
  '312212',
  '322112',
  '322211',
  '212123',
  '212321',
  '232121',
  '111323',
  '131123',
  '131321',
  '112313',
  '132113',
  '132311',
  '211313',
  '231113',
  '231311',
  '112133',
  '112331',
  '132131',
  '113123',
  '113321',
  '133121',
  '313121',
  '211331',
  '231131',
  '213113',
  '213311',
  '213131',
  '311123',
  '311321',
  '331121',
  '312113',
  '312311',
  '332111',
  '314111',
  '221411',
  '431111',
  '111224',
  '111422',
  '121124',
  '121421',
  '141122',
  '141221',
  '112214',
  '112412',
  '122114',
  '122411',
  '142112',
  '142211',
  '241211',
  '221114',
  '413111',
  '241112',
  '134111',
  '111242',
  '121142',
  '121241',
  '114212',
  '124112',
  '124211',
  '411212',
  '421112',
  '421211',
  '212141',
  '214121',
  '412121',
  '111143',
  '111341',
  '131141',
  '114113',
  '114311',
  '411113',
  '411311',
  '113141',
  '114131',
  '311141',
  '411131',
  '211412',
  '211214',
  '211232',
  '2331112',
];
export const PATRONES_CODE128 = Object.freeze(PATRONES);

const INICIO_B = 104;
const INICIO_C = 105;
const PARADA = 106;
/** En el juego C, el símbolo 100 cambia al juego B. */
const CAMBIO_A_B = 100;

/**
 * Los valores de Code 128 de un texto, con el inicio, el control y la parada.
 * @param {string} texto Caracteres ASCII imprimibles (del espacio a "~").
 * @returns {number[]}
 */
export function valoresCode128(texto) {
  if (!texto || !/^[\x20-\x7e]+$/.test(texto)) {
    throw new RangeError('El código solo puede tener letras, números y signos comunes');
  }
  const valorEnB = (/** @type {string} */ caracter) => caracter.charCodeAt(0) - 32;
  const pares = (/** @type {string} */ digitos) => (digitos.match(/\d\d/g) ?? []).map(Number);
  const soloDigitos = /^\d+$/.test(texto);
  /** @type {number[]} */
  let datos;
  let inicio = INICIO_C;
  if (soloDigitos && texto.length % 2 === 0) {
    datos = pares(texto);
  } else if (soloDigitos && texto.length >= 5) {
    // Un EAN de 13 dígitos sin control válido: 6 pares, el cambio a B y el último dígito.
    datos = [
      ...pares(texto.slice(0, -1)),
      CAMBIO_A_B,
      valorEnB(/** @type {string} */ (texto.at(-1))),
    ];
  } else {
    datos = [...texto].map(valorEnB);
    inicio = INICIO_B;
  }
  const suma = datos.reduce((total, valor, indice) => total + valor * (indice + 1), inicio);
  return [inicio, ...datos, suma % 103, PARADA];
}

/**
 * Las barras de un código: dónde empieza cada una y su ancho, en módulos, y el ancho total
 * (sin las zonas en blanco de los lados, que pone quien lo dibuja).
 * @param {string} texto
 * @returns {{ barras: { x: number, ancho: number }[], ancho: number }}
 */
export function barrasCode128(texto) {
  /** @type {{ x: number, ancho: number }[]} */
  const barras = [];
  let x = 0;
  for (const valor of valoresCode128(texto)) {
    const anchos = [.../** @type {string} */ (PATRONES[valor])].map(Number);
    anchos.forEach((ancho, indice) => {
      // Las posiciones pares son barras; las impares, espacios.
      if (indice % 2 === 0) barras.push({ x, ancho });
      x += ancho;
    });
  }
  return { barras, ancho: x };
}
