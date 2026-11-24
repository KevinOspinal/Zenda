// @ts-check
// Rutas de los puntos por compra (SuperZenda). Se montan en /puntos y van con el módulo de
// clientes del plan.
// - El supervisor y la gerencia ven quiénes tienen puntos y cuántos hay en total.
// - En la caja (también el cajero): los puntos de un cliente y su historial.
// Los puntos se ganan y se usan al cobrar la venta (método de pago "puntos" en POST /ventas).
// Las reglas del programa se cambian en PATCH /negocios/actual.
import { Router } from 'express';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './puntos.controller.js';
import { esquemaParamsCliente } from './puntos.schemas.js';

const GERENCIA = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);
const SUPERVISAN = /** @type {const} */ ([...GERENCIA, 'supervisor']);
const EN_LA_CAJA = /** @type {const} */ ([...SUPERVISAN, 'cajero']);

export const rutasPuntos = Router();
rutasPuntos.use(autenticar, exigirNicho('supermercado'), exigirModulo('clientes'));

rutasPuntos.get('/', permitirRoles(...SUPERVISAN), controlador.listar);
rutasPuntos.get(
  '/:clienteId',
  permitirRoles(...EN_LA_CAJA),
  validar({ params: esquemaParamsCliente }),
  controlador.historial,
);
