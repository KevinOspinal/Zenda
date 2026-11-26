// @ts-check
// Rutas de las devoluciones de SuperZenda. Se montan en /devoluciones. Las usan quienes cobran:
// el cajero (con el PIN de quien autoriza, lo revisa el servicio), el supervisor, el
// administrador, el dueño y el administrador de Zenda.
import { Router } from 'express';
import { esquemaParamsId } from '../../lib/esquemas.js';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './devoluciones.controller.js';
import { esquemaDevolver, esquemaParamsVenta } from './devoluciones.schemas.js';

const cobran = permitirRoles(
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
);

export const rutasDevoluciones = Router();
rutasDevoluciones.use(autenticar, exigirNicho('supermercado'));

rutasDevoluciones.get(
  '/venta/:pedidoId',
  cobran,
  validar({ params: esquemaParamsVenta }),
  controlador.consultarVenta,
);
rutasDevoluciones.post('/', cobran, validar({ body: esquemaDevolver }), controlador.devolver);
rutasDevoluciones.get('/:id', cobran, validar({ params: esquemaParamsId }), controlador.obtener);
