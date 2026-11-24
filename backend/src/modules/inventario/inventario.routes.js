// @ts-check
// Rutas del inventario.
// - Consultar stock y movimientos: cajero, administrador, dueño y administrador de Zenda.
// - Registrar compras y ajustes: administrador, dueño y administrador de Zenda.
// Solo si el plan del negocio trae el módulo de inventario. Las ventas descuentan el stock
// aunque no lo traiga, para que esté al día si el módulo se vuelve a encender.
import { Router } from 'express';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './inventario.controller.js';
import { esquemaParamsProducto, esquemaRegistrarMovimiento } from './inventario.schemas.js';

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
