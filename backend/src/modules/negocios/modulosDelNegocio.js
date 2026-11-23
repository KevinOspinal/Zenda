// @ts-check
// Qué módulos tiene activos un negocio en este momento y cómo se exige uno antes de usarlo.
//
// Se lee de la base en cada uso (no del token): así, cuando Zenda enciende o apaga un módulo, el
// cambio aplica de inmediato en todos los dispositivos del negocio, sin esperar a que el token
// se renueve.
//
// La regla al apagar un módulo: se bloquea empezar algo nuevo, pero lo que ya estaba en curso
// se puede terminar (por ejemplo, un domicilio que ya salió se puede entregar y liquidar).
import { MODULOS_OPCIONALES } from '../../config/modulos.js';
import { AppError } from '../../lib/errors.js';
import { modulosActivos } from './planDelNegocio.js';

/** @typedef {import('../../config/modulos.js').ClaveModulo} ClaveModulo */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */

/**
 * Lee los módulos activos del negocio. La tabla tenants no tiene RLS, así que sirve tanto el
 * cliente de Prisma como una transacción ya abierta con conNegocio.
 * @param {Pick<TransaccionPrisma, 'tenant'>} cliente
 * @param {string} tenantId
 * @returns {Promise<string[]>}
 */
export async function modulosDelNegocio(cliente, tenantId) {
  const negocio = await cliente.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: {
      modulosAgregados: true,
      modulosQuitados: true,
      planDeZenda: { select: { modulos: true } },
    },
  });
  return modulosActivos(negocio.planDeZenda.modulos, negocio);
}

/**
 * Indica si el negocio tiene activo un módulo.
 * @param {Pick<TransaccionPrisma, 'tenant'>} cliente
 * @param {string} tenantId
 * @param {ClaveModulo} clave
 */
export async function tieneModulo(cliente, tenantId, clave) {
  return (await modulosDelNegocio(cliente, tenantId)).includes(clave);
}

/**
 * Exige que el negocio tenga activo un módulo.
 * @param {Pick<TransaccionPrisma, 'tenant'>} cliente
 * @param {string} tenantId
 * @param {ClaveModulo} clave
 * @throws {AppError} 403 MODULO_NO_INCLUIDO si el plan del negocio no lo trae.
 */
export async function exigirQueTengaModulo(cliente, tenantId, clave) {
  if (!(await tieneModulo(cliente, tenantId, clave))) {
    throw new AppError(
      403,
      'MODULO_NO_INCLUIDO',
      `${MODULOS_OPCIONALES[clave].nombre} no viene en el plan de este negocio`,
    );
  }
}
