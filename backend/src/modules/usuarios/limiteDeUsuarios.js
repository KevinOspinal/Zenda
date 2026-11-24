// @ts-check
// Límite de usuarios del plan del negocio (ver limiteDeUsuarios en planDelNegocio.js).
//
// Cuentan los usuarios activos que atienden o administran: dueño, administrador, supervisor,
// cajero y mesero. No cuentan la cocina ni los domiciliarios (son pantallas de apoyo que el negocio no
// debe dejar de usar por el plan) ni la cuenta del administrador de Zenda.
//
// Si el negocio ya tiene más usuarios que su límite (por ejemplo, porque bajó de plan), los que
// tiene siguen funcionando; solo no puede sumar otro hasta quedar por debajo del límite.
import { AppError } from '../../lib/errors.js';
import { limiteDeUsuarios } from '../negocios/planDelNegocio.js';

/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('../../config/roles.js').Rol} Rol */

/** Roles que cuentan para el límite de usuarios del plan. */
export const ROLES_CON_LIMITE = /** @type {const} */ ([
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
  'mesero',
]);

/**
 * Indica si un usuario con ese rol y ese estado cuenta para el límite.
 * @param {{ rol: Rol, activo: boolean }} usuario
 */
export function cuentaParaElLimite({ rol, activo }) {
  return activo && ROLES_CON_LIMITE.some((conLimite) => conLimite === rol);
}

/**
 * Exige que el negocio tenga cupo para un usuario más de los que cuentan para el límite. Se
 * llama antes de crear uno, reactivarlo o pasarlo a un rol que cuenta.
 * @param {TransaccionPrisma} tx Transacción abierta con conNegocio.
 * @param {string} tenantId
 * @throws {AppError} 422 LIMITE_DE_USUARIOS si ya llegó al límite.
 */
export async function exigirCupoDeUsuarios(tx, tenantId) {
  // 1. Bloquear la fila del negocio hasta el final de la transacción: así dos altas al mismo
  //    tiempo no pueden pasar el límite (la segunda espera y cuenta la primera).
  await tx.$queryRaw`SELECT 1 FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;

  // 2. El límite del negocio: el suyo propio o el de su plan. Null = ilimitados.
  const negocio = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { maxUsuarios: true, planDeZenda: { select: { maxUsuarios: true } } },
  });
  const limite = limiteDeUsuarios(negocio.planDeZenda, negocio);
  if (limite === null) return;

  // 3. Contar los que ya cuentan (RLS deja solo los de este negocio).
  const activos = await tx.usuario.count({
    where: { activo: true, rol: { in: [...ROLES_CON_LIMITE] } },
  });
  if (activos >= limite) {
    throw new AppError(
      422,
      'LIMITE_DE_USUARIOS',
      `El plan del negocio permite ${limite} usuarios activos (sin contar cocina ni ` +
        'domiciliarios). Desactive uno o amplíe el plan',
    );
  }
}
