// @ts-check
// En qué turno de caja trabaja cada petición.
//
// - Restaurantes (Zenda): una sola caja. Hay un solo turno abierto a la vez y no lleva caja.
// - Supermercados (SuperZenda): varias cajas físicas. Cada equipo de caja dice cuál es la suya
//   (`cajaId`) y trabaja en el turno abierto de esa caja.
//
// En un supermercado cada cajero responde por el efectivo de su caja: solo usa (vende, ve el
// resumen, hace retiros y cierra) el turno que él abrió. El supervisor, el administrador y el
// dueño pueden usar cualquiera, por ejemplo para cubrir a un cajero o cerrar su caja.
import { AppError } from '../../lib/errors.js';
import { errorNoDisponibleEnElNicho, tipoDelNegocio } from '../negocios/nichoDelNegocio.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */

/** Lo que se trae con cada turno: su caja y quién lo abrió (para los mensajes y la app). */
export const INCLUIR_EN_TURNO = /** @type {const} */ ({
  caja: { select: { id: true, nombre: true } },
  abiertoPor: { select: { id: true, nombre: true } },
});

/**
 * @typedef {object} TurnoConCaja
 * @property {string} id
 * @property {string | null} cajaId
 * @property {string} abiertoPorId
 * @property {{ id: string, nombre: string } | null} caja
 * @property {{ id: string, nombre: string }} abiertoPor
 */

/**
 * Revisa la caja que llega según el tipo del negocio: un supermercado la necesita y un
 * restaurante no la tiene.
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @param {string | undefined} cajaId
 * @returns {Promise<string | null>} La caja del supermercado, o null en un restaurante.
 * @throws {AppError} 422 CAJA_REQUERIDA; 403 NO_DISPONIBLE_EN_ESTE_NEGOCIO.
 */
export async function cajaSegunElNegocio(tx, tenantId, cajaId) {
  const tipo = await tipoDelNegocio(tx, tenantId);
  if (tipo === 'supermercado') {
    if (!cajaId) {
      throw new AppError(422, 'CAJA_REQUERIDA', 'Elige la caja de este equipo');
    }
    return cajaId;
  }
  if (cajaId) throw errorNoDisponibleEnElNicho(tipo, 'Tener varias cajas');
  return null;
}

/**
 * El turno abierto de la caja (en un supermercado) o del negocio (en un restaurante), con su
 * caja y quién lo abrió. Null si la caja está cerrada.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {string | undefined} cajaId
 * @throws {AppError} 422 CAJA_REQUERIDA; 403 NO_DISPONIBLE_EN_ESTE_NEGOCIO.
 */
export async function buscarTurnoAbierto(tx, sesion, cajaId) {
  const caja = await cajaSegunElNegocio(tx, sesion.tenantId, cajaId);
  return tx.turnoCaja.findFirst({
    where: { cajaId: caja, cerradoEn: null },
    include: INCLUIR_EN_TURNO,
  });
}

/**
 * El turno abierto por esta persona en un supermercado (una persona tiene máximo una caja
 * abierta). Lo usan los pedidos que se toman sin decir la caja.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 */
export function buscarTurnoDeLaPersona(tx, sesion) {
  return tx.turnoCaja.findFirst({
    where: { abiertoPorId: sesion.usuarioId, cajaId: { not: null }, cerradoEn: null },
    include: INCLUIR_EN_TURNO,
  });
}

/**
 * Turno abierto con el que se toma un pedido (POST /pedidos, que no dice la caja): el del
 * negocio en un restaurante; en un supermercado, el de la caja que tiene abierta quien lo toma.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @returns {Promise<{ id: string } | null>}
 */
export async function turnoParaTomarPedido(tx, sesion) {
  const tipo = await tipoDelNegocio(tx, sesion.tenantId);
  if (tipo === 'supermercado') return buscarTurnoDeLaPersona(tx, sesion);
  return tx.turnoCaja.findFirst({ where: { cajaId: null, cerradoEn: null }, select: { id: true } });
}

/**
 * Exige que quien llama pueda usar el turno: en un supermercado, un cajero solo usa el turno
 * que él abrió.
 * @param {DatosSesion} sesion
 * @param {TurnoConCaja} turno
 * @throws {AppError} 403 CAJA_DE_OTRA_PERSONA.
 */
export function exigirQuePuedaUsarElTurno(sesion, turno) {
  if (turno.caja && sesion.rol === 'cajero' && turno.abiertoPorId !== sesion.usuarioId) {
    throw new AppError(
      403,
      'CAJA_DE_OTRA_PERSONA',
      `${turno.caja.nombre} la abrió ${turno.abiertoPor.nombre}: solo esa persona o un ` +
        'supervisor la puede usar',
    );
  }
}
