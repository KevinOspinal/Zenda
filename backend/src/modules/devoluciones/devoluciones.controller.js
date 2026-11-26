// @ts-check
// Controladores de las devoluciones de SuperZenda: reciben la petición ya validada, llaman al
// servicio y arman la respuesta HTTP.
import { obtenerSesion } from '../../middlewares/auth.js';
import * as servicio from './devoluciones.service.js';

/**
 * GET /devoluciones/venta/:pedidoId
 * @type {import('express').RequestHandler}
 */
export async function consultarVenta(_req, res) {
  const { params } = res.locals.entrada;
  res.json(await servicio.consultarVenta(obtenerSesion(res), params.pedidoId));
}

/**
 * POST /devoluciones → 201 con la devolución (200 si ya había llegado).
 * @type {import('express').RequestHandler}
 */
export async function devolver(_req, res) {
  const resultado = await servicio.devolver(obtenerSesion(res), res.locals.entrada.body);
  res.status(resultado.repetida ? 200 : 201).json(resultado);
}

/**
 * GET /devoluciones/:id
 * @type {import('express').RequestHandler}
 */
export async function obtener(_req, res) {
  const { params } = res.locals.entrada;
  res.json(await servicio.obtenerDevolucion(obtenerSesion(res), params.id));
}
