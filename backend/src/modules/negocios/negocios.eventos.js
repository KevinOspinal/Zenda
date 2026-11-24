// @ts-check
// Eventos en tiempo real del negocio: el aviso de que Zenda cambió su plan.
import { EVENTOS, emitirANegocio } from '../../sockets/eventos.js';

/**
 * Avisa a los dispositivos del negocio que cambió su plan, con los mismos datos del plan que da
 * GET /auth/yo, para que la app se ajuste sin recargar. Se llama cuando la transacción ya se
 * confirmó. Lo usan las rutas del administrador de Zenda del negocio y las de la consola.
 * @param {string} tenantId
 * @param {{ suscripcion: object, modulos: string[], maxUsuarios: number | null,
 *   maxCajas: number | null }} negocio
 */
export function avisarCambioDePlan(tenantId, { suscripcion, modulos, maxUsuarios, maxCajas }) {
  emitirANegocio(tenantId, EVENTOS.NEGOCIO_PLAN, { suscripcion, modulos, maxUsuarios, maxCajas });
}
