// @ts-check
// Rutas de las compras a proveedores de un supermercado (SuperZenda). Se montan en /compras.
// Las usan el administrador, el dueño y el administrador de Zenda: llevan costos y lo que se le
// debe a cada proveedor. Necesitan el módulo de inventario del plan.
import { Router } from 'express';
import { esquemaParamsId } from '../../lib/esquemas.js';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './compras.controller.js';
import {
  esquemaCrearCompra,
  esquemaFiltrosCompras,
  esquemaPagarCompra,
} from './compras.schemas.js';

export const rutasCompras = Router();
rutasCompras.use(
  autenticar,
  permitirRoles('administrador_zenda', 'dueno', 'administrador'),
  exigirNicho('supermercado'),
  exigirModulo('inventario'),
);

rutasCompras.get('/', validar({ query: esquemaFiltrosCompras }), controlador.listar);
// Antes de /:id, para que "por-pagar" no se lea como un id.
rutasCompras.get('/por-pagar', controlador.porPagar);
rutasCompras.get('/:id', validar({ params: esquemaParamsId }), controlador.obtener);
rutasCompras.post('/', validar({ body: esquemaCrearCompra }), controlador.crear);
rutasCompras.post(
  '/:id/pagos',
  validar({ params: esquemaParamsId, body: esquemaPagarCompra }),
  controlador.pagar,
);
