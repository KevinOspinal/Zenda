// @ts-check
// Código de barras EAN-13 para las etiquetas de góndola: es el mismo de los empaques, así que
// mide lo mismo que en el producto (95 módulos, unos 24 mm) y cualquier lector de la caja lo lee.
// Solo se usa si el código tiene 13 dígitos y el dígito de control es correcto; si no, la
// etiqueta usa Code 128 (ver codigo128.js).
// Estructura: guarda 101, 6 dígitos a la izquierda (con paridad L o G según el primer dígito),
// guarda central 01010, 6 dígitos a la derecha (R) y guarda final 101.

/** Patrones de 7 módulos de cada dígito, en sus tres juegos. */
const JUEGO_L = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
];
const JUEGO_G = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111',
];
const JUEGO_R = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
];
/** El primer dígito no se dibuja: decide con qué juego (L o G) van los 6 de la izquierda. */
const PARIDADES = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
];

/** Módulos de las guardas (las barras que bajan más): inicio, centro y final. */
const GUARDAS = [
  [0, 3],
  [45, 50],
  [92, 95],
];

/**
 * El dígito de control de los 12 primeros: pesos 1 y 3 alternados.
 * @param {string} doceDigitos
 */
export function digitoDeControlEan13(doceDigitos) {
  const suma = [...doceDigitos].reduce(
    (total, digito, indice) => total + Number(digito) * (indice % 2 === 0 ? 1 : 3),
    0,
  );
  return (10 - (suma % 10)) % 10;
}

/**
 * Si el código es un EAN-13 válido (13 dígitos con su control correcto).
 * @param {string | null | undefined} codigo
 */
export function esEan13Valido(codigo) {
  if (!codigo || !/^\d{13}$/.test(codigo)) return false;
  return digitoDeControlEan13(codigo.slice(0, 12)) === Number(codigo[12]);
}

/**
 * Las barras de un EAN-13: dónde empieza cada una, su ancho en módulos y si es guarda.
 * @param {string} codigo Un EAN-13 válido.
 * @returns {{ barras: { x: number, ancho: number, guarda: boolean }[], ancho: number }}
 */
export function barrasEan13(codigo) {
  if (!esEan13Valido(codigo)) throw new RangeError('El código no es un EAN-13 válido');
  const paridad = /** @type {string} */ (PARIDADES[Number(codigo[0])]);
  const izquierda = [...codigo.slice(1, 7)].map(
    (digito, indice) => (paridad[indice] === 'L' ? JUEGO_L : JUEGO_G)[Number(digito)],
  );
  const derecha = [...codigo.slice(7)].map((digito) => JUEGO_R[Number(digito)]);
  const modulos = `101${izquierda.join('')}01010${derecha.join('')}101`;

  /** @type {{ x: number, ancho: number, guarda: boolean }[]} */
  const barras = [];
  for (let x = 0; x < modulos.length; x += 1) {
    if (modulos[x] !== '1') continue;
    // Una barra son los módulos negros seguidos.
    let ancho = 1;
    while (modulos[x + ancho] === '1') ancho += 1;
    const guarda = GUARDAS.some(
      ([desde, hasta]) => x >= /** @type {number} */ (desde) && x < /** @type {number} */ (hasta),
    );
    barras.push({ x, ancho, guarda });
    x += ancho - 1;
  }
  return { barras, ancho: modulos.length };
}
