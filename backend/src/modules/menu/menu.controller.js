// @ts-check
// Controladores del menú: leen la entrada validada, llaman al servicio y responden.
import { obtenerSesion } from '../../middlewares/auth.js';
import * as busqueda from './busquedaDeProductos.js';
import * as importacion from './importacionDeProductos.js';
import { TIPO_EXCEL } from './excelDeProductos.js';
import * as servicio from './menu.service.js';
import * as precios from './preciosEnBloque.js';

/**
 * GET /categorias
 * @type {import('express').RequestHandler}
 */
export async function listarCategorias(_req, res) {
  res.json(await servicio.listarCategorias(obtenerSesion(res)));
}

/**
 * POST /categorias → 201
 * @type {import('express').RequestHandler}
 */
export async function crearCategoria(_req, res) {
  const categoria = await servicio.crearCategoria(obtenerSesion(res), res.locals.entrada.body);
  res.status(201).json(categoria);
}

/**
 * PATCH /categorias/:id
 * @type {import('express').RequestHandler}
 */
export async function actualizarCategoria(_req, res) {
  const { params, body } = res.locals.entrada;
  res.json(await servicio.actualizarCategoria(obtenerSesion(res), params.id, body));
}

/**
 * DELETE /categorias/:id → 204
 * @type {import('express').RequestHandler}
 */
export async function eliminarCategoria(_req, res) {
  await servicio.eliminarCategoria(obtenerSesion(res), res.locals.entrada.params.id);
  res.status(204).end();
}

/**
 * GET /menu
 * @type {import('express').RequestHandler}
 */
export async function obtenerMenu(_req, res) {
  res.json(await servicio.obtenerMenu(obtenerSesion(res)));
}

/**
 * GET /productos
 * @type {import('express').RequestHandler}
 */
export async function listarProductos(_req, res) {
  res.json(await servicio.listarProductos(obtenerSesion(res), res.locals.entrada.query));
}

/**
 * GET /productos/:id
 * @type {import('express').RequestHandler}
 */
export async function obtenerProducto(_req, res) {
  res.json(await servicio.obtenerProducto(obtenerSesion(res), res.locals.entrada.params.id));
}

/**
 * POST /productos → 201
 * @type {import('express').RequestHandler}
 */
export async function crearProducto(_req, res) {
  const producto = await servicio.crearProducto(obtenerSesion(res), res.locals.entrada.body);
  res.status(201).json(producto);
}

/**
 * PATCH /productos/:id
 * @type {import('express').RequestHandler}
 */
export async function actualizarProducto(_req, res) {
  const { params, body } = res.locals.entrada;
  res.json(await servicio.actualizarProducto(obtenerSesion(res), params.id, body));
}

// ───────────────────────────── Catálogo grande (SuperZenda) ─────────────────────────────

/**
 * GET /productos/buscar
 * @type {import('express').RequestHandler}
 */
export async function buscarProductos(_req, res) {
  res.json(await busqueda.buscarProductos(obtenerSesion(res), res.locals.entrada.query));
}

/**
 * GET /productos/codigo/:codigo
 * @type {import('express').RequestHandler}
 */
export async function buscarPorCodigo(_req, res) {
  res.json(await busqueda.buscarPorCodigo(obtenerSesion(res), res.locals.entrada.params.codigo));
}

/**
 * GET /productos/teclas-rapidas
 * @type {import('express').RequestHandler}
 */
export async function teclasRapidas(_req, res) {
  res.json(await busqueda.listarTeclasRapidas(obtenerSesion(res)));
}

/**
 * POST /productos/precios-en-bloque
 * @type {import('express').RequestHandler}
 */
export async function cambiarPreciosEnBloque(_req, res) {
  res.json(await precios.cambiarPreciosEnBloque(obtenerSesion(res), res.locals.entrada.body));
}

/**
 * POST /productos/importar?modo=revisar|aplicar. El cuerpo es el archivo .xlsx.
 * @type {import('express').RequestHandler}
 */
export async function importarProductos(_req, res) {
  const { body, query } = res.locals.entrada;
  res.json(await importacion.importarProductos(obtenerSesion(res), body, query.modo));
}

/**
 * GET /productos/exportar → archivo .xlsx
 * @type {import('express').RequestHandler}
 */
export async function exportarProductos(_req, res) {
  const archivo = await importacion.exportarProductos(obtenerSesion(res));
  const hoy = new Date().toISOString().slice(0, 10);
  res.type(TIPO_EXCEL).attachment(`productos-${hoy}.xlsx`).send(archivo);
}
