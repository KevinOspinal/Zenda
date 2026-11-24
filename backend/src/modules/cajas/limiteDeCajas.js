// @ts-check
// Límite de cajas del plan del negocio (SuperZenda, ver limiteDeCajas en planDelNegocio.js).
//
// Cuentan las cajas activas. Si el negocio ya tiene más de las que permite su plan (por
// ejemplo, porque bajó de plan), las que tiene siguen funcionando; solo no puede crear ni
// activar otra hasta quedar por debajo del límite.
import { AppError } from '../../lib/errors.js';
import { limiteDeCajas } from '../negocios/planDelNegocio.js';

/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */

/**
 * Cuántas cajas puede tener activas el negocio. Null = ilimitadas.
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @returns {Promise<number | null>}
 */
export async function limiteDeCajasDelNegocio(tx, tenantId) {
  const negocio = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { maxCajas: true, planDeZenda: { select: { maxCajas: true } } },
  });
  return limiteDeCajas(negocio.planDeZenda, negocio);
}

/**
 * Exige que el negocio tenga cupo para una caja activa más. Se llama antes de crear una caja o
 * de volver a activarla.
 * @param {TransaccionPrisma} tx Transacción abierta con conNegocio.
 * @param {string} tenantId
 * @throws {AppError} 422 LIMITE_DE_CAJAS si ya llegó al límite.
 */
export async function exigirCupoDeCajas(tx, tenantId) {
  // 1. Bloquear la fila del negocio hasta el final de la transacción: así dos altas al mismo
  //    tiempo no pueden pasar el límite (la segunda espera y cuenta la primera).
  await tx.$queryRaw`SELECT 1 FROM tenants WHERE id = ${tenantId}::uuid FOR UPDATE`;

  // 2. El límite del negocio: el suyo propio o el de su plan. Null = ilimitadas.
  const limite = await limiteDeCajasDelNegocio(tx, tenantId);
  if (limite === null) return;

  // 3. Contar las activas (RLS deja solo las de este negocio).
  const activas = await tx.caja.count({ where: { activa: true } });
  if (activas >= limite) {
    throw new AppError(
      422,
      'LIMITE_DE_CAJAS',
      `Tu plan permite ${limite === 1 ? '1 caja' : `${limite} cajas`}. Desactiva una o habla ` +
        'con Zenda para ampliar el plan',
    );
  }
}
