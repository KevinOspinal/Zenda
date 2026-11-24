// @ts-check
// Rutas de la venta rápida de SuperZenda. Se montan en /ventas. Venden quienes cobran: cajero,
// supervisor, administrador, dueño y administrador de Zenda.
import { Router } from 'express';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './ventas.controller.js';
import { esquemaVenta } from './ventas.schemas.js';

export const rutasVentas = Router();
rutasVentas.use(autenticar, exigirNicho('supermercado'));

rutasVentas.post(
  '/',
  permitirRoles('administrador_zenda', 'dueno', 'administrador', 'supervisor', 'cajero'),
  validar({ body: esquemaVenta }),
  controlador.vender,
);
