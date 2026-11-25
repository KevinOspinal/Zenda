// @ts-check
// Las ventas hechas sin internet, guardadas en el equipo hasta enviarlas (ver base.js y el
// store cajaSinConexion). Cada una lleva el cuerpo completo de POST /ventas: al enviarla, el API
// la registra una sola vez aunque llegue repetida (uuidOffline).
import { baseLocal, copiaParaGuardar, hayBaseLocal } from './base.js';

/**
 * Una venta guardada en el equipo.
 * @typedef {object} VentaSinEnviar
 * @property {string} uuidOffline
 * @property {string} tenantId
 * @property {Record<string, any>} cuerpo El de POST /ventas, con `vendidaEn`.
 * @property {import('../utils/ventaRapida.js').LineaDeVenta[]} lineas Como se vendió (para
 *   recalcular el total si un precio cambió).
 * @property {string} total El que se le cobró al cliente.
 * @property {Record<string, { descuento: string, promocion: string }>} [descuentos] Lo que le
 *   descontó una promoción a cada línea (por id de línea), para el comprobante.
 * @property {number} creadaEn
 * @property {'pendiente' | 'error'} estado
 * @property {{ codigo: string, mensaje: string } | null} error Por qué el API no la recibió.
 */

/** @param {VentaSinEnviar} venta */
export async function guardarVentaSinEnviar(venta) {
  if (!hayBaseLocal()) {
    throw new Error('Este equipo no puede guardar ventas sin internet. Usa otro navegador.');
  }
  await baseLocal().table('ventas').put(copiaParaGuardar(venta));
}

/**
 * Las del negocio, de la más vieja a la más nueva (así se envían).
 * @param {string} tenantId
 * @returns {Promise<VentaSinEnviar[]>}
 */
export async function ventasSinEnviar(tenantId) {
  if (!hayBaseLocal()) return [];
  const ventas = await baseLocal().table('ventas').where('tenantId').equals(tenantId).toArray();
  return ventas.sort((a, b) => a.creadaEn - b.creadaEn);
}

/**
 * @param {string} uuidOffline
 * @param {Partial<VentaSinEnviar>} cambios
 */
export async function actualizarVentaSinEnviar(uuidOffline, cambios) {
  await baseLocal().table('ventas').update(uuidOffline, copiaParaGuardar(cambios));
}

/** @param {string} uuidOffline */
export async function quitarVentaSinEnviar(uuidOffline) {
  await baseLocal().table('ventas').delete(uuidOffline);
}
