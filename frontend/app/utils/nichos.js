// @ts-check
// Los dos tipos de negocio (nichos) que atiende Zenda, cada uno con su marca. Son los mismos
// del backend (src/config/nichos.js), que entrega el tipo en `tipoNegocio` del negocio:
// - restaurante: Zenda, para restaurantes, cafeterías, heladerías y hamburgueserías.
// - supermercado: SuperZenda, para supermercados y minimercados de 3 a 4 cajas.
//
// Es una sola app: el tipo decide la marca que se ve, las secciones del menú (un supermercado
// no tiene mesas ni cocina) y algunos textos. El que bloquea lo que no es del tipo es el
// backend (403 NO_DISPONIBLE_EN_ESTE_NEGOCIO).

/**
 * @typedef {object} Nicho
 * @property {string} marca Cómo se llama el producto para ese tipo de negocio.
 * @property {string} nombre Para quién es, en plural.
 * @property {string} descripcion Qué negocios atiende, en una línea.
 * @property {string} lema La frase de la marca en el ingreso.
 * @property {string} icono
 */

export const NICHOS = Object.freeze({
  restaurante: {
    marca: 'Zenda',
    nombre: 'Restaurantes',
    descripcion: 'Restaurantes, cafeterías, heladerías y hamburgueserías',
    lema: 'Tu restaurante en orden, del pedido al cobro.',
    icono: 'i-lucide-utensils-crossed',
  },
  supermercado: {
    marca: 'SuperZenda',
    nombre: 'Supermercados',
    descripcion: 'Supermercados y minimercados de 3 a 4 cajas',
    lema: 'Tu supermercado en orden, del inventario a la caja.',
    icono: 'i-lucide-shopping-cart',
  },
});

/** @typedef {keyof typeof NICHOS} TipoNegocio */

/** Los tipos de negocio, en orden. */
export const TIPOS_NEGOCIO = /** @type {TipoNegocio[]} */ (Object.keys(NICHOS));

/**
 * Los datos de un tipo de negocio. Uno que no conoce (o ninguno, un API de antes de
 * SuperZenda) se toma como restaurante, que es lo que eran todos los negocios antes.
 * @param {string | null | undefined} tipo
 * @returns {Nicho}
 */
export function datosDelNicho(tipo) {
  return NICHOS[/** @type {TipoNegocio} */ (tipo)] ?? NICHOS.restaurante;
}

/**
 * La marca que ve un negocio: Zenda o SuperZenda.
 * @param {string | null | undefined} tipo
 */
export function marcaDelNicho(tipo) {
  return datosDelNicho(tipo).marca;
}

/**
 * El plan que prueba un negocio nuevo de cada tipo si no se elige otro, como en el backend.
 * Estos planes no se pueden archivar (el backend responde PLAN_POR_DEFECTO).
 * @type {Readonly<Record<TipoNegocio, string>>}
 */
export const PLAN_INICIAL = Object.freeze({ restaurante: 'restaurante', supermercado: 'super' });

/**
 * Indica si un plan es el inicial de algún tipo de negocio.
 * @param {string} clave
 */
export function esPlanInicial(clave) {
  return Object.values(PLAN_INICIAL).includes(clave);
}

/**
 * Roles que existen solo en un tipo de negocio, como en el backend. Los que no están aquí son
 * de los dos. Un supermercado no tiene meseros ni pantalla de cocina; el supervisor es de sus
 * cajas.
 * @type {Readonly<Partial<Record<import('./roles.js').Rol, TipoNegocio>>>}
 */
const ROLES_DE_UN_NICHO = Object.freeze({
  mesero: 'restaurante',
  cocina: 'restaurante',
  supervisor: 'supermercado',
});

/**
 * Indica si un rol se puede usar en un tipo de negocio.
 * @param {import('./roles.js').Rol} rol
 * @param {string} tipo
 */
export function rolDelNicho(rol, tipo) {
  const soloEn = ROLES_DE_UN_NICHO[rol];
  return !soloEn || soloEn === tipo;
}
