// @ts-check
// Los dos tipos de negocio (nichos) que atiende Zenda, cada uno con su marca:
// - restaurante: Zenda, para restaurantes, cafeterías, heladerías y hamburgueserías.
// - supermercado: SuperZenda, para supermercados y minimercados de 3 a 4 cajas.
//
// Es un solo sistema: mismo API, misma base y misma consola. Cada negocio es de un solo tipo,
// que se elige al crearlo y no cambia después. El tipo decide su marca, sus pantallas, sus
// módulos y los planes que puede tener. Lo compartido (usuarios, caja y arqueo, cobro,
// clientes, reportes, auditoría...) funciona igual para los dos.

/**
 * @typedef {object} Nicho
 * @property {string} marca Cómo se llama el producto para ese tipo de negocio.
 * @property {string} nombre Para quién es, en plural.
 * @property {string} descripcion Qué negocios atiende, en una línea.
 */

export const NICHOS = Object.freeze({
  restaurante: {
    marca: 'Zenda',
    nombre: 'Restaurantes',
    descripcion: 'Restaurantes, cafeterías, heladerías y hamburgueserías',
  },
  supermercado: {
    marca: 'SuperZenda',
    nombre: 'Supermercados',
    descripcion: 'Supermercados y minimercados de 3 a 4 cajas',
  },
});

/** @typedef {keyof typeof NICHOS} TipoNegocio */

/** Los tipos de negocio, en orden (para validar con Zod). */
export const TIPOS_NEGOCIO = /** @type {[TipoNegocio, ...TipoNegocio[]]} */ (Object.keys(NICHOS));

/**
 * El plan que prueba un negocio nuevo de cada tipo si no se elige otro. El de los restaurantes
 * también es el valor por defecto de tenants.plan (prisma/schema.prisma).
 * @type {Readonly<Record<TipoNegocio, string>>}
 */
export const PLAN_INICIAL = Object.freeze({
  restaurante: 'restaurante',
  supermercado: 'super',
});

/**
 * Roles que existen solo en un tipo de negocio. Los que no están aquí son de los dos.
 * Un supermercado no tiene meseros ni pantalla de cocina; el supervisor es de sus cajas.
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
 * @param {TipoNegocio} tipo
 */
export function rolDelNicho(rol, tipo) {
  const soloEn = ROLES_DE_UN_NICHO[rol];
  return !soloEn || soloEn === tipo;
}

/** @typedef {import('./impuestos.js').RegimenImpuesto} RegimenImpuesto */

/**
 * El régimen de impuestos con el que empieza un negocio nuevo de cada tipo si no se indica
 * otro (ver config/impuestos.js). Se cambia después desde la configuración del negocio.
 * @type {Readonly<Record<TipoNegocio, RegimenImpuesto>>}
 */
export const REGIMEN_INICIAL = Object.freeze({
  restaurante: 'responsable_inc',
  supermercado: 'no_responsable',
});

/**
 * Regímenes que existen solo en un tipo de negocio. El impuesto al consumo (INC) es del
 * servicio de restaurante: SuperZenda no lo maneja.
 * @type {Readonly<Partial<Record<RegimenImpuesto, TipoNegocio>>>}
 */
const REGIMENES_DE_UN_NICHO = Object.freeze({ responsable_inc: 'restaurante' });

/**
 * Indica si un régimen de impuestos se puede usar en un tipo de negocio.
 * @param {RegimenImpuesto} regimen
 * @param {TipoNegocio} tipo
 */
export function regimenDelNicho(regimen, tipo) {
  const soloEn = REGIMENES_DE_UN_NICHO[regimen];
  return !soloEn || soloEn === tipo;
}
