// @ts-check
// Controladores de las compras a proveedores (SuperZenda).
import { obtenerSesion } from '../../middlewares/auth.js';
import * as servicio from './compras.service.js';

/**
 * GET /compras
 * @type {import('express').RequestHandler}
 */
export async function listar(_req, res) {
  res.json(await servicio.listarCompras(obtenerSesion(res), res.locals.entrada.query));
}

/**
 * GET /compras/por-pagar
 * @type {import('express').RequestHandler}
 */
export async function porPagar(_req, res) {
  res.json(await servicio.listarPorPagar(obtenerSesion(res)));
}

/**
 * GET /compras/:id
 * @type {import('express').RequestHandler}
 */
export async function obtener(_req, res) {
  res.json(await servicio.obtenerCompra(obtenerSesion(res), res.locals.entrada.params.id));
}

/**
 * POST /compras → 201 con la compra registrada (200 si ya había llegado).
 * @type {import('express').RequestHandler}
 */
export async function crear(_req, res) {
  const resultado = await servicio.crearCompra(obtenerSesion(res), res.locals.entrada.body);
  res.status(resultado.repetida ? 200 : 201).json(resultado);
}

/**
 * POST /compras/:id/pagos → 201 con la compra y su saldo nuevo.
 * @type {import('express').RequestHandler}
 */
export async function pagar(_req, res) {
  const { params, body } = res.locals.entrada;
  res.status(201).json(await servicio.pagarCompra(obtenerSesion(res), params.id, body));
}
