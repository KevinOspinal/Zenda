// @ts-check
// Rutas del fiado (SuperZenda). Se montan en /fiado y van con el módulo de clientes del plan.
// - La gerencia y el supervisor ven quién debe; la gerencia cambia los cupos.
// - En la caja (también el cajero): el estado de cuenta de un cliente y recibir sus abonos.
// Fiar se hace al cobrar la venta (método de pago "fiado" en POST /ventas).
import { Router } from 'express';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './fiado.controller.js';
import {
  esquemaCambiarCupo,
  esquemaParamsCliente,
  esquemaRegistrarAbono,
} from './fiado.schemas.js';

const GERENCIA = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);
const SUPERVISAN = /** @type {const} */ ([...GERENCIA, 'supervisor']);
const EN_LA_CAJA = /** @type {const} */ ([...SUPERVISAN, 'cajero']);

export const rutasFiado = Router();
rutasFiado.use(autenticar, exigirNicho('supermercado'), exigirModulo('clientes'));

rutasFiado.get('/', permitirRoles(...SUPERVISAN), controlador.listar);
rutasFiado.get(
  '/:clienteId',
  permitirRoles(...EN_LA_CAJA),
  validar({ params: esquemaParamsCliente }),
  controlador.estadoDeCuenta,
);
rutasFiado.patch(
  '/:clienteId/cupo',
  permitirRoles(...GERENCIA),
  validar({ params: esquemaParamsCliente, body: esquemaCambiarCupo }),
  controlador.cambiarCupo,
);
rutasFiado.post(
  '/:clienteId/abonos',
  permitirRoles(...EN_LA_CAJA),
  validar({ params: esquemaParamsCliente, body: esquemaRegistrarAbono }),
  controlador.registrarAbono,
);
