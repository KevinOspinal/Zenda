// @ts-check
// Controladores de los proveedores (SuperZenda).
import { obtenerSesion } from '../../middlewares/auth.js';
import * as servicio from './proveedores.service.js';

/**
 * GET /proveedores
 * @type {import('express').RequestHandler}
 */
export async function listar(_req, res) {
  res.json(await servicio.listarProveedores(obtenerSesion(res), res.locals.entrada.query));
}

/**
 * POST /proveedores → 201
 * @type {import('express').RequestHandler}
 */
export async function crear(_req, res) {
  res.status(201).json(await servicio.crearProveedor(obtenerSesion(res), res.locals.entrada.body));
}

/**
 * PATCH /proveedores/:id
 * @type {import('express').RequestHandler}
 */
export async function actualizar(_req, res) {
  const { params, body } = res.locals.entrada;
  res.json(await servicio.actualizarProveedor(obtenerSesion(res), params.id, body));
}
