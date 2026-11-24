// @ts-check
// Rutas del menú. Todos los roles pueden consultarlo; solo lo editan el administrador de Zenda,
// el dueño y el administrador.
import express, { Router } from 'express';
import { esquemaParamsId } from '../../lib/esquemas.js';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './menu.controller.js';
import {
  esquemaActualizarCategoria,
  esquemaActualizarProducto,
  esquemaArchivoExcel,
  esquemaBusquedaProductos,
  esquemaCrearCategoria,
  esquemaCrearProducto,
  esquemaFiltrosProductos,
  esquemaModoImportacion,
  esquemaParamsCodigo,
  esquemaPreciosEnBloque,
} from './menu.schemas.js';

/** Tamaño máximo del Excel de productos que se sube. */
const TAMANO_MAXIMO_EXCEL = '5mb';

/** Roles que pueden cambiar el menú y los precios. */
const editanMenu = permitirRoles('administrador_zenda', 'dueno', 'administrador');

// /menu: vista para tomar pedidos (categorías con productos activos).
export const rutasMenu = Router();
rutasMenu.use(autenticar);
rutasMenu.get('/', controlador.obtenerMenu);

// /categorias
export const rutasCategorias = Router();
rutasCategorias.use(autenticar);
rutasCategorias.get('/', controlador.listarCategorias);
rutasCategorias.post(
  '/',
  editanMenu,
  validar({ body: esquemaCrearCategoria }),
  controlador.crearCategoria,
);
rutasCategorias.patch(
  '/:id',
  editanMenu,
  validar({ params: esquemaParamsId, body: esquemaActualizarCategoria }),
  controlador.actualizarCategoria,
);
rutasCategorias.delete(
  '/:id',
  editanMenu,
  validar({ params: esquemaParamsId }),
  controlador.eliminarCategoria,
);

// /productos (no se eliminan: se desactivan con activo=false para no afectar ventas pasadas)
export const rutasProductos = Router();
rutasProductos.use(autenticar);
rutasProductos.get('/', validar({ query: esquemaFiltrosProductos }), controlador.listarProductos);
// Catálogo grande (SuperZenda): búsqueda por páginas, escaneo, Excel y precios en bloque. Van
// antes de /:id para que "buscar" o "exportar" no se tomen como un id.
rutasProductos.get(
  '/buscar',
  validar({ query: esquemaBusquedaProductos }),
  controlador.buscarProductos,
);
rutasProductos.get('/teclas-rapidas', controlador.teclasRapidas);
rutasProductos.get(
  '/codigo/:codigo',
  validar({ params: esquemaParamsCodigo }),
  controlador.buscarPorCodigo,
);
// El costo va en el Excel: solo lo descargan quienes editan el menú.
rutasProductos.get('/exportar', editanMenu, controlador.exportarProductos);
rutasProductos.post(
  '/importar',
  editanMenu,
  // El archivo llega tal cual (no en JSON). Más de 5 MB responde 413.
  express.raw({ type: () => true, limit: TAMANO_MAXIMO_EXCEL }),
  validar({ query: esquemaModoImportacion, body: esquemaArchivoExcel }),
  controlador.importarProductos,
);
rutasProductos.post(
  '/precios-en-bloque',
  editanMenu,
  validar({ body: esquemaPreciosEnBloque }),
  controlador.cambiarPreciosEnBloque,
);
rutasProductos.get('/:id', validar({ params: esquemaParamsId }), controlador.obtenerProducto);
rutasProductos.post(
  '/',
  editanMenu,
  validar({ body: esquemaCrearProducto }),
  controlador.crearProducto,
);
rutasProductos.patch(
  '/:id',
  editanMenu,
  validar({ params: esquemaParamsId, body: esquemaActualizarProducto }),
  controlador.actualizarProducto,
);
