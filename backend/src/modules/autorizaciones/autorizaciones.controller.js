// @ts-check
// Controladores de las autorizaciones de la caja (SuperZenda): reciben la petición ya validada,
// llaman al servicio y arman la respuesta HTTP.
import { obtenerSesion } from '../../middlewares/auth.js';
import * as servicio from './autorizaciones.service.js';

/**
 * GET /autorizaciones/quienes-autorizan
 * @type {import('express').RequestHandler}
 */
export async function quienesAutorizan(_req, res) {
  res.json(await servicio.listarQuienesAutorizan(obtenerSesion(res)));
}

/**
 * POST /autorizaciones
 * @type {import('express').RequestHandler}
 */
export async function autorizar(_req, res) {
  res.json(await servicio.autorizar(obtenerSesion(res), res.locals.entrada.body));
}

/**
 * PUT /autorizaciones/pin → 204 sin contenido.
 * @type {import('express').RequestHandler}
 */
export async function guardarPin(_req, res) {
  await servicio.guardarPin(obtenerSesion(res), res.locals.entrada.body);
  res.status(204).end();
}
