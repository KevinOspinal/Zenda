// @ts-check
// Rutas de los proveedores de un supermercado (SuperZenda). Se montan en /proveedores.
// Las usan el administrador, el dueño y el administrador de Zenda: muestran lo que se les debe.
// Necesitan el módulo de inventario del plan (proveedores y compras van con él).
import { Router } from 'express';
import { esquemaParamsId } from '../../lib/esquemas.js';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './proveedores.controller.js';
import {
  esquemaActualizarProveedor,
  esquemaCrearProveedor,
  esquemaFiltrosProveedores,
} from './proveedores.schemas.js';

export const rutasProveedores = Router();
rutasProveedores.use(
  autenticar,
  permitirRoles('administrador_zenda', 'dueno', 'administrador'),
  exigirNicho('supermercado'),
  exigirModulo('inventario'),
);

rutasProveedores.get('/', validar({ query: esquemaFiltrosProveedores }), controlador.listar);
rutasProveedores.post('/', validar({ body: esquemaCrearProveedor }), controlador.crear);
rutasProveedores.patch(
  '/:id',
  validar({ params: esquemaParamsId, body: esquemaActualizarProveedor }),
  controlador.actualizar,
);
