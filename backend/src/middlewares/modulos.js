// @ts-check
// Middleware que deja pasar solo a los negocios cuyo plan trae un módulo (inventario, clientes,
// reportes...). Va después de `autenticar`. Las reglas están en
// modules/negocios/modulosDelNegocio.js.
//
// No hay excepción para el administrador de Zenda: si entra a un negocio, ve lo mismo que ve el
// negocio con su plan.
import { prisma } from '../lib/db.js';
import { exigirQueTengaModulo } from '../modules/negocios/modulosDelNegocio.js';
import { obtenerSesion } from './auth.js';

/** @typedef {import('../config/modulos.js').ClaveModulo} ClaveModulo */

/**
 * Responde 403 MODULO_NO_INCLUIDO si el negocio no tiene activo el módulo.
 * @param {ClaveModulo} clave
 * @returns {import('express').RequestHandler & { moduloRequerido: ClaveModulo }}
 *
 * @example
 * router.use(autenticar, exigirModulo('inventario'));
 */
export function exigirModulo(clave) {
  /** @type {import('express').RequestHandler} */
  const revisarModulo = async (_req, res, next) => {
    await exigirQueTengaModulo(prisma, obtenerSesion(res).tenantId, clave);
    next();
  };
  // El módulo queda a la vista para que la prueba de la documentación compare cada ruta con lo
  // que dice Swagger sobre el módulo que necesita.
  return Object.assign(revisarModulo, { moduloRequerido: clave });
}
