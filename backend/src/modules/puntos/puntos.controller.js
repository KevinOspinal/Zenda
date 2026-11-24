// @ts-check
// Controladores de los puntos: leen la entrada ya validada y responden con lo del servicio.
import { obtenerSesion } from '../../middlewares/auth.js';
import * as servicio from './puntos.service.js';

/**
 * GET /puntos
 * @type {import('express').RequestHandler}
 */
export async function listar(_req, res) {
  res.json(await servicio.listarClientesConPuntos(obtenerSesion(res)));
}

/**
 * GET /puntos/:clienteId
 * @type {import('express').RequestHandler}
 */
export async function historial(_req, res) {
  const { params } = res.locals.entrada;
  res.json(await servicio.historialDePuntos(obtenerSesion(res), params.clienteId));
}
