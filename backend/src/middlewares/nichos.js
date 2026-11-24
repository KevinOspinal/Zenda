// @ts-check
// Middleware que deja pasar solo a los negocios de un tipo (ver config/nichos.js). Por ejemplo,
// las mesas, la cocina y las opciones de los platos son de los restaurantes: un supermercado
// (SuperZenda) no las tiene. Va después de `autenticar`.
//
// El tipo se lee de la base en cada uso, como los módulos del plan (middlewares/modulos.js). No
// hay excepción para el administrador de Zenda: dentro de un negocio ve lo mismo que el negocio.
import { prisma } from '../lib/db.js';
import { exigirQueSeaDelNicho } from '../modules/negocios/nichoDelNegocio.js';
import { obtenerSesion } from './auth.js';

/** @typedef {import('../config/nichos.js').TipoNegocio} TipoNegocio */

/**
 * Responde 403 NO_DISPONIBLE_EN_ESTE_NEGOCIO si el negocio no es del tipo indicado.
 * @param {TipoNegocio} tipo
 * @returns {import('express').RequestHandler & { nichoRequerido: TipoNegocio }}
 *
 * @example
 * router.use(autenticar, exigirNicho('restaurante'));
 */
export function exigirNicho(tipo) {
  /** @type {import('express').RequestHandler} */
  const revisarNicho = async (_req, res, next) => {
    await exigirQueSeaDelNicho(prisma, obtenerSesion(res).tenantId, tipo);
    next();
  };
  // El tipo queda a la vista para que la prueba de la documentación compare cada ruta con lo
  // que dice Swagger.
  return Object.assign(revisarNicho, { nichoRequerido: tipo });
}
