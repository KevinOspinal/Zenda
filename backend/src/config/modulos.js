// @ts-check
// Módulos de Zenda que se encienden o se apagan según el plan del negocio.
//
// La lista vive en el código porque cada módulo es código (rutas y pantallas): desde Zenda se
// decide qué módulos trae cada plan y qué ajustes tiene cada negocio, pero no se pueden crear
// módulos nuevos sin programarlos.
//
// Lo que no está aquí viene en todos los planes: mesas, mostrador y cocina; pedidos, cobro,
// caja y arqueo; el menú con opciones; el resumen de cada turno; los usuarios y la
// configuración.

/**
 * @typedef {object} Modulo
 * @property {string} nombre Como se le dice al cliente.
 * @property {string} descripcion Qué trae, en una línea.
 */

/** Módulos opcionales, en el orden en que se muestran. */
export const MODULOS_OPCIONALES = Object.freeze({
  domicilios: {
    nombre: 'Domicilios',
    descripcion: 'Pedidos a domicilio, domiciliarios y la pantalla de entregas del domiciliario',
  },
  avisos_mesero: {
    nombre: 'Avisos al mesero',
    descripcion: 'El mesero sabe al instante qué platos están listos para llevar a la mesa',
  },
  inventario: {
    nombre: 'Inventario',
    descripcion: 'Existencias de los productos, compras y ajustes, y lo que se descuenta al vender',
  },
  clientes: {
    nombre: 'Clientes',
    descripcion: 'La agenda de clientes a cuyo nombre se factura',
  },
  reportes: {
    nombre: 'Tablero del dueño',
    descripcion: 'Ventas por día y por hora, productos más vendidos y métodos de pago',
  },
  auditoria: {
    nombre: 'Auditoría',
    descripcion: 'Quién anuló, cambió precios o cerró la caja, y cuándo',
  },
  historial_caja: {
    nombre: 'Historial de turnos de caja',
    descripcion: 'Todos los turnos cerrados, con su resumen y el resultado del arqueo',
  },
});

/** @typedef {keyof typeof MODULOS_OPCIONALES} ClaveModulo */

/** Claves de los módulos opcionales, en orden (para validar con Zod y ordenar listas). */
export const CLAVES_MODULOS = /** @type {[ClaveModulo, ...ClaveModulo[]]} */ (
  Object.keys(MODULOS_OPCIONALES)
);
