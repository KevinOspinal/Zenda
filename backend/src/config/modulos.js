// @ts-check
// Módulos de Zenda que se encienden o se apagan según el plan del negocio.
//
// La lista vive en el código porque cada módulo es código (rutas y pantallas): desde Zenda se
// decide qué módulos trae cada plan y qué ajustes tiene cada negocio, pero no se pueden crear
// módulos nuevos sin programarlos.
//
// Lo que no está aquí viene en todos los planes: pedidos, cobro, caja y arqueo; el menú; el
// resumen de cada turno; los usuarios y la configuración. Además, en los restaurantes (Zenda):
// mesas, mostrador, cocina y las opciones de los platos.
//
// Cada módulo dice de qué tipos de negocio es (ver config/nichos.js): un plan o un negocio solo
// puede tener los módulos de su tipo. Los avisos al mesero son de los restaurantes; los
// domicilios también, por ahora: en SuperZenda llegan cuando se adapte el alistamiento del
// pedido (hoy un domicilio solo sale cuando la cocina lo tiene listo).

/** @typedef {import('./nichos.js').TipoNegocio} TipoNegocio */

/**
 * @typedef {object} Modulo
 * @property {string} nombre Como se le dice al cliente.
 * @property {string} descripcion Qué trae, en una línea.
 * @property {ReadonlyArray<TipoNegocio>} nichos Tipos de negocio que lo pueden tener.
 */

/** Los dos tipos de negocio, para los módulos que son de ambos. */
const DE_LOS_DOS = Object.freeze(/** @type {TipoNegocio[]} */ (['restaurante', 'supermercado']));
/** Solo los restaurantes. */
const SOLO_RESTAURANTES = Object.freeze(/** @type {TipoNegocio[]} */ (['restaurante']));
// Hoy ningún módulo opcional es solo de los supermercados (SuperZenda): los suyos (cajas,
// puntos, devoluciones) vienen con su tipo de negocio.

/** Módulos opcionales, en el orden en que se muestran (cada uno es un Modulo). */
export const MODULOS_OPCIONALES = Object.freeze({
  domicilios: {
    nombre: 'Domicilios',
    descripcion: 'Pedidos a domicilio, domiciliarios y la pantalla de entregas del domiciliario',
    nichos: SOLO_RESTAURANTES,
  },
  avisos_mesero: {
    nombre: 'Avisos al mesero',
    descripcion: 'El mesero sabe al instante qué platos están listos para llevar a la mesa',
    nichos: SOLO_RESTAURANTES,
  },
  inventario: {
    nombre: 'Inventario',
    descripcion: 'Existencias de los productos, compras y ajustes, y lo que se descuenta al vender',
    nichos: DE_LOS_DOS,
  },
  clientes: {
    nombre: 'Clientes',
    descripcion: 'La agenda de clientes a cuyo nombre se factura',
    nichos: DE_LOS_DOS,
  },
  reportes: {
    nombre: 'Tablero del dueño',
    descripcion: 'Ventas por día y por hora, productos más vendidos y métodos de pago',
    nichos: DE_LOS_DOS,
  },
  auditoria: {
    nombre: 'Auditoría',
    descripcion: 'Quién anuló, cambió precios o cerró la caja, y cuándo',
    nichos: DE_LOS_DOS,
  },
  historial_caja: {
    nombre: 'Historial de turnos de caja',
    descripcion: 'Todos los turnos cerrados, con su resumen y el resultado del arqueo',
    nichos: DE_LOS_DOS,
  },
  // En los restaurantes también con días de la semana y hora feliz.
  promociones: {
    nombre: 'Promociones',
    descripcion: 'Descuentos, 2x1 y precio por cantidad que se aplican solos al cobrar',
    nichos: DE_LOS_DOS,
  },
  // Necesita también el tablero del dueño (`reportes`): el Excel se descarga desde ahí.
  // Cada tipo de negocio tiene su libro (reportes/excel/): el de un restaurante trae meseros,
  // propinas y domicilios; el de un supermercado, margen y devoluciones.
  reportes_excel: {
    nombre: 'Reportes en Excel',
    descripcion:
      'El informe del periodo en Excel: ventas por día, lo más vendido, cierres de caja y más',
    nichos: DE_LOS_DOS,
  },
});

/** @typedef {keyof typeof MODULOS_OPCIONALES} ClaveModulo */

/** Claves de los módulos opcionales, en orden (para validar con Zod y ordenar listas). */
export const CLAVES_MODULOS = /** @type {[ClaveModulo, ...ClaveModulo[]]} */ (
  Object.keys(MODULOS_OPCIONALES)
);

/**
 * Indica si un módulo es de un tipo de negocio.
 * @param {string} clave
 * @param {TipoNegocio} tipo
 */
export function esModuloDelNicho(clave, tipo) {
  const modulo = MODULOS_OPCIONALES[/** @type {ClaveModulo} */ (clave)];
  return Boolean(modulo?.nichos.includes(tipo));
}

/**
 * Los módulos de una lista que no son de un tipo de negocio (para rechazarlos).
 * @param {Iterable<string>} modulos
 * @param {TipoNegocio} tipo
 * @returns {string[]}
 */
export function modulosDeOtroNicho(modulos, tipo) {
  return [...modulos].filter((clave) => !esModuloDelNicho(clave, tipo));
}
