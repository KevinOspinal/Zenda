// @ts-check
// Rutas de las autorizaciones de la caja (SuperZenda). Se montan en /autorizaciones.
// - Ver quién autoriza y pedir una autorización: quienes venden y cobran.
// - Crear o cambiar el PIN propio: quienes autorizan (supervisor, administrador y dueño).
import { Router } from 'express';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './autorizaciones.controller.js';
import { AUTORIZAN, esquemaAutorizar, esquemaGuardarPin } from './autorizaciones.schemas.js';

const cobran = permitirRoles(
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
);
const autorizan = permitirRoles(...AUTORIZAN);

export const rutasAutorizaciones = Router();
rutasAutorizaciones.use(autenticar, exigirNicho('supermercado'));

rutasAutorizaciones.get('/quienes-autorizan', cobran, controlador.quienesAutorizan);
rutasAutorizaciones.post('/', cobran, validar({ body: esquemaAutorizar }), controlador.autorizar);
rutasAutorizaciones.put(
  '/pin',
  autorizan,
  validar({ body: esquemaGuardarPin }),
  controlador.guardarPin,
);
