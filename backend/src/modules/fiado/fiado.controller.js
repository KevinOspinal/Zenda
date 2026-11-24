// @ts-check
// Controladores del fiado: leen la entrada ya validada y responden con lo del servicio.
import { obtenerSesion } from '../../middlewares/auth.js';
import * as servicio from './fiado.service.js';

/**
 * GET /fiado
 * @type {import('express').RequestHandler}
 */
export async function listar(_req, res) {
  res.json(await servicio.listarCuentas(obtenerSesion(res)));
}

/**
 * GET /fiado/:clienteId
 * @type {import('express').RequestHandler}
 */
export async function estadoDeCuenta(_req, res) {
  const { params } = res.locals.entrada;
  res.json(await servicio.estadoDeCuenta(obtenerSesion(res), params.clienteId));
}

/**
 * PATCH /fiado/:clienteId/cupo
 * @type {import('express').RequestHandler}
 */
export async function cambiarCupo(_req, res) {
  const { params, body } = res.locals.entrada;
  res.json(await servicio.cambiarCupo(obtenerSesion(res), params.clienteId, body));
}

/**
 * POST /fiado/:clienteId/abonos
 * @type {import('express').RequestHandler}
 */
export async function registrarAbono(_req, res) {
  const { params, body } = res.locals.entrada;
  res.status(201).json(await servicio.registrarAbono(obtenerSesion(res), params.clienteId, body));
}
