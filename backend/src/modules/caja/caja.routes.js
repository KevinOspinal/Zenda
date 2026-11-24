// @ts-check
// Rutas de la caja.
// - Saber si la caja está abierta (sin montos): todos los roles.
// - Abrir, ver y cerrar el turno: cajero, administrador, dueño y administrador de Zenda.
// - Historial de turnos y arqueos: administrador, dueño y administrador de Zenda, si el plan
//   del negocio trae el historial de turnos de caja.
import { Router } from 'express';
import { esquemaParamsId } from '../../lib/esquemas.js';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './caja.controller.js';
import { esquemaAbrirCaja, esquemaCerrarCaja } from './caja.schemas.js';

const manejanCaja = permitirRoles(
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
);
const venHistorial = permitirRoles('administrador_zenda', 'dueno', 'administrador');
const conHistorial = exigirModulo('historial_caja');

export const rutasCaja = Router();
rutasCaja.use(autenticar);

rutasCaja.get('/estado', controlador.estado);
rutasCaja.post('/abrir', manejanCaja, validar({ body: esquemaAbrirCaja }), controlador.abrir);
rutasCaja.get('/actual', manejanCaja, controlador.actual);
rutasCaja.post('/cerrar', manejanCaja, validar({ body: esquemaCerrarCaja }), controlador.cerrar);
rutasCaja.get('/turnos', venHistorial, conHistorial, controlador.listarTurnos);
rutasCaja.get(
  '/turnos/:id',
  venHistorial,
  conHistorial,
  validar({ params: esquemaParamsId }),
  controlador.obtenerTurno,
);
