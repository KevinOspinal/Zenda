// @ts-check
// Rutas del inventario.
// - Consultar stock y movimientos: cajero, administrador, dueño y administrador de Zenda.
// - Registrar compras y ajustes: administrador, dueño y administrador de Zenda.
// - Kardex (lleva costos): administrador, dueño y administrador de Zenda.
// - SuperZenda: mermas y conteos, también el supervisor (recorre la tienda y la bodega).
// Solo si el plan del negocio trae el módulo de inventario. Las ventas descuentan el stock
// aunque no lo traiga, para que esté al día si el módulo se vuelve a encender.
import { Router } from 'express';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './inventario.controller.js';
import {
  esquemaFiltrosKardex,
  esquemaParamsProducto,
  esquemaRegistrarConteo,
  esquemaRegistrarMerma,
  esquemaRegistrarMovimiento,
} from './inventario.schemas.js';

export const rutasInventario = Router();
rutasInventario.use(autenticar, exigirModulo('inventario'));

rutasInventario.get(
  '/',
  permitirRoles('administrador_zenda', 'dueno', 'administrador', 'supervisor', 'cajero'),
  controlador.listar,
);
rutasInventario.get(
  '/:productoId/movimientos',
  permitirRoles('administrador_zenda', 'dueno', 'administrador', 'supervisor', 'cajero'),
  validar({ params: esquemaParamsProducto }),
  controlador.movimientos,
);
rutasInventario.post(
  '/movimientos',
  permitirRoles('administrador_zenda', 'dueno', 'administrador'),
  validar({ body: esquemaRegistrarMovimiento }),
  controlador.registrar,
);
rutasInventario.get(
  '/:productoId/kardex',
  permitirRoles('administrador_zenda', 'dueno', 'administrador'),
  validar({ params: esquemaParamsProducto, query: esquemaFiltrosKardex }),
  controlador.kardex,
);
rutasInventario.post(
  '/mermas',
  permitirRoles('administrador_zenda', 'dueno', 'administrador', 'supervisor'),
  exigirNicho('supermercado'),
  validar({ body: esquemaRegistrarMerma }),
  controlador.merma,
);
rutasInventario.post(
  '/conteos',
  permitirRoles('administrador_zenda', 'dueno', 'administrador', 'supervisor'),
  exigirNicho('supermercado'),
  validar({ body: esquemaRegistrarConteo }),
  controlador.conteo,
);
