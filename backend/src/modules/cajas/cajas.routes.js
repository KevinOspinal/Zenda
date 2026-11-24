// @ts-check
// Rutas de las cajas físicas de un supermercado (SuperZenda). Se montan en /cajas.
// - Ver las cajas y cuáles están abiertas: todos los roles (el cajero elige la de su equipo).
// - Crearlas, renombrarlas, ordenarlas y desactivarlas: administrador, dueño y administrador
//   de Zenda.
import { Router } from 'express';
import { esquemaParamsId } from '../../lib/esquemas.js';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './cajas.controller.js';
import { esquemaActualizarCaja, esquemaCrearCaja } from './cajas.schemas.js';

const editanCajas = permitirRoles('administrador_zenda', 'dueno', 'administrador');

export const rutasCajas = Router();
rutasCajas.use(autenticar, exigirNicho('supermercado'));

rutasCajas.get('/', controlador.listar);
rutasCajas.post('/', editanCajas, validar({ body: esquemaCrearCaja }), controlador.crear);
rutasCajas.patch(
  '/:id',
  editanCajas,
  validar({ params: esquemaParamsId, body: esquemaActualizarCaja }),
  controlador.actualizar,
);
