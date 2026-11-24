// @ts-check
// Controladores de las cajas físicas (SuperZenda).
import { obtenerSesion } from '../../middlewares/auth.js';
import * as servicio from './cajas.service.js';

/**
 * GET /cajas
 * @type {import('express').RequestHandler}
 */
export async function listar(_req, res) {
  res.json(await servicio.listarCajas(obtenerSesion(res)));
}

/**
 * POST /cajas → 201
 * @type {import('express').RequestHandler}
 */
export async function crear(_req, res) {
  res.status(201).json(await servicio.crearCaja(obtenerSesion(res), res.locals.entrada.body));
}

/**
 * PATCH /cajas/:id
 * @type {import('express').RequestHandler}
 */
export async function actualizar(_req, res) {
  const { params, body } = res.locals.entrada;
  res.json(await servicio.actualizarCaja(obtenerSesion(res), params.id, body));
}
