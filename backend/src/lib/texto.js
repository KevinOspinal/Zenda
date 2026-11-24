// @ts-check
// Utilidades de texto que se repiten en varios módulos.

/**
 * Texto en minúsculas y sin tildes (la ñ queda como n), para comparar o buscar sin importar
 * cómo se escribió: "Fríjol" y "FRIJOL" quedan iguales.
 * @param {string} texto
 */
export function sinTildes(texto) {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
