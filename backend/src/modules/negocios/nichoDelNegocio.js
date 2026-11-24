// @ts-check
// De qué tipo es un negocio (restaurante o supermercado, ver config/nichos.js), cómo se exige
// un tipo antes de usar algo que solo existe en él, y que sus planes y módulos sean de su tipo.
import { MODULOS_OPCIONALES, modulosDeOtroNicho } from '../../config/modulos.js';
import { NICHOS, regimenDelNicho } from '../../config/nichos.js';
import { AppError } from '../../lib/errors.js';

/** @typedef {import('../../config/nichos.js').TipoNegocio} TipoNegocio */
/** @typedef {import('../../config/modulos.js').ClaveModulo} ClaveModulo */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */

/**
 * Lee el tipo del negocio. La tabla tenants no tiene RLS, así que sirve tanto el cliente de
 * Prisma como una transacción ya abierta con conNegocio.
 * @param {Pick<TransaccionPrisma, 'tenant'>} cliente
 * @param {string} tenantId
 * @returns {Promise<TipoNegocio>}
 */
export async function tipoDelNegocio(cliente, tenantId) {
  const negocio = await cliente.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { tipoNegocio: true },
  });
  return negocio.tipoNegocio;
}

/**
 * Error de algo que no existe en el tipo de este negocio. Dice el nombre del producto que
 * usa el negocio (Zenda o SuperZenda).
 * @param {TipoNegocio} tipoDelNegocio
 * @param {string} [que] Qué no está disponible, por ejemplo "Las mesas".
 */
export function errorNoDisponibleEnElNicho(tipoDelNegocio, que = 'Esta función') {
  return new AppError(
    403,
    'NO_DISPONIBLE_EN_ESTE_NEGOCIO',
    `${que} no está disponible en ${NICHOS[tipoDelNegocio].marca}`,
  );
}

/**
 * Exige que el negocio sea de un tipo.
 * @param {Pick<TransaccionPrisma, 'tenant'>} cliente
 * @param {string} tenantId
 * @param {TipoNegocio} tipo
 * @throws {AppError} 403 NO_DISPONIBLE_EN_ESTE_NEGOCIO si es de otro tipo.
 */
export async function exigirQueSeaDelNicho(cliente, tenantId, tipo) {
  const delNegocio = await tipoDelNegocio(cliente, tenantId);
  if (delNegocio !== tipo) throw errorNoDisponibleEnElNicho(delNegocio);
}

/**
 * Error de un límite de cajas en un restaurante: solo los supermercados (SuperZenda) tienen
 * varias cajas.
 */
export function errorCajasSoloEnSupermercados() {
  return new AppError(
    422,
    'CAJAS_SOLO_EN_SUPERMERCADOS',
    'Los restaurantes tienen una sola caja: el límite de cajas es de SuperZenda',
  );
}

/**
 * Exige que un plan sea del tipo del negocio: un supermercado no puede tener un plan de
 * restaurante, ni al revés.
 * @param {{ nombre: string, tipoNegocio: TipoNegocio }} plan
 * @param {TipoNegocio} tipoDelNegocio
 * @throws {AppError} 422 PLAN_DE_OTRO_TIPO.
 */
export function exigirPlanDelNicho(plan, tipoDelNegocio) {
  if (plan.tipoNegocio === tipoDelNegocio) return;
  throw new AppError(
    422,
    'PLAN_DE_OTRO_TIPO',
    `El plan ${plan.nombre} es de ${NICHOS[plan.tipoNegocio].marca} y este negocio usa ` +
      NICHOS[tipoDelNegocio].marca,
  );
}

/**
 * Exige que el régimen de impuestos se pueda usar en el tipo de negocio: un supermercado no
 * cobra el impuesto al consumo de los restaurantes.
 * @param {import('../../config/nichos.js').RegimenImpuesto} regimen
 * @param {TipoNegocio} tipo
 * @throws {AppError} 422 REGIMEN_DE_OTRO_TIPO.
 */
export function exigirRegimenDelNicho(regimen, tipo) {
  if (regimenDelNicho(regimen, tipo)) return;
  throw new AppError(
    422,
    'REGIMEN_DE_OTRO_TIPO',
    `El impuesto al consumo (INC) es de los restaurantes: no se usa en ${NICHOS[tipo].marca}`,
  );
}

/**
 * Exige que todos los módulos de una lista sean del tipo de negocio (los de un plan, o los que
 * Zenda enciende en un negocio).
 * @param {Iterable<string>} modulos
 * @param {TipoNegocio} tipo
 * @throws {AppError} 422 MODULO_DE_OTRO_TIPO.
 */
export function exigirModulosDelNicho(modulos, tipo) {
  const ajenos = modulosDeOtroNicho(modulos, tipo);
  if (ajenos.length === 0) return;
  const nombres = ajenos.map(
    (clave) => MODULOS_OPCIONALES[/** @type {ClaveModulo} */ (clave)]?.nombre ?? clave,
  );
  throw new AppError(
    422,
    'MODULO_DE_OTRO_TIPO',
    `${nombres.join(', ')}: no se puede usar en ${NICHOS[tipo].marca}`,
  );
}
