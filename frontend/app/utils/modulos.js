// @ts-check
// Módulos de Zenda que se encienden o se apagan según el plan del negocio (el backend los
// define en src/config/modulos.js y entrega los activos en `modulos` de GET /auth/yo y GET
// /negocios/actual). Aquí solo está cómo se llama cada uno.

/** Nombre de cada módulo, como se le dice al cliente. */
export const NOMBRES_MODULO = Object.freeze({
  domicilios: 'Domicilios',
  avisos_mesero: 'Avisos al mesero',
  inventario: 'Inventario',
  clientes: 'Clientes',
  reportes: 'Tablero del dueño',
  auditoria: 'Auditoría',
  historial_caja: 'Historial de turnos de caja',
});

/**
 * Nombre de un módulo; si no lo conoce (uno nuevo), su clave.
 * @param {string} clave
 */
export function nombreDelModulo(clave) {
  return NOMBRES_MODULO[/** @type {keyof typeof NOMBRES_MODULO} */ (clave)] ?? clave;
}
