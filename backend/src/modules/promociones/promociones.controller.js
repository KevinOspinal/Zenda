// @ts-check
// Controladores de las promociones: leen la entrada ya validada y responden con lo del servicio.
import { obtenerSesion } from '../../middlewares/auth.js';
import * as servicio from './promociones.service.js';

/**
 * GET /promociones
 * @type {import('express').RequestHandler}
 */
export async function listar(_req, res) {
  res.json(await servicio.listarPromociones(obtenerSesion(res)));
}

/**
 * GET /promociones/hoy
 * @type {import('express').RequestHandler}
 */
export async function deHoy(_req, res) {
  res.json(await servicio.promocionesDeHoy(obtenerSesion(res)));
}

/**
 * POST /promociones
 * @type {import('express').RequestHandler}
 */
export async function crear(_req, res) {
  res.status(201).json(await servicio.crearPromocion(obtenerSesion(res), res.locals.entrada.body));
}

/**
 * PUT /promociones/:id
 * @type {import('express').RequestHandler}
 */
export async function actualizar(_req, res) {
  const { params, body } = res.locals.entrada;
  res.json(await servicio.actualizarPromocion(obtenerSesion(res), params.id, body));
}

/**
 * DELETE /promociones/:id
 * @type {import('express').RequestHandler}
 */
export async function eliminar(_req, res) {
  await servicio.eliminarPromocion(obtenerSesion(res), res.locals.entrada.params.id);
  res.status(204).end();
}
