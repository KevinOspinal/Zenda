// @ts-check
// Rutas de la caja.
// - Saber si la caja está abierta (sin montos): todos los roles.
// - Abrir, ver y cerrar el turno: cajero, administrador, dueño y administrador de Zenda.
// - Retiros, egresos (gastos) y abrir el cajón: quienes manejan la caja. En un supermercado, si
//   es un cajero, con el PIN de quien autoriza; en un restaurante lo registra quien está en la
//   caja, sin PIN, y queda con su nombre en el cierre y en la auditoría.
// - Historial de turnos y arqueos: administrador, dueño y administrador de Zenda, si el plan
//   del negocio trae el historial de turnos de caja.
// En un supermercado, cada equipo dice cuál es su caja (`cajaId`): ver turnoAbierto.js.
import { Router } from 'express';
import { esquemaParamsId } from '../../lib/esquemas.js';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './caja.controller.js';
import {
  esquemaAbrirCaja,
  esquemaCajaElegida,
  esquemaCerrarCaja,
  esquemaMovimientoCaja,
} from './caja.schemas.js';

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

rutasCaja.get('/estado', validar({ query: esquemaCajaElegida }), controlador.estado);
rutasCaja.post('/abrir', manejanCaja, validar({ body: esquemaAbrirCaja }), controlador.abrir);
rutasCaja.get('/actual', manejanCaja, validar({ query: esquemaCajaElegida }), controlador.actual);
rutasCaja.post('/cerrar', manejanCaja, validar({ body: esquemaCerrarCaja }), controlador.cerrar);
rutasCaja.post(
  '/movimientos',
  manejanCaja,
  validar({ body: esquemaMovimientoCaja }),
  controlador.registrarMovimiento,
);
rutasCaja.get('/turnos', venHistorial, conHistorial, controlador.listarTurnos);
rutasCaja.get(
  '/turnos/:id',
  venHistorial,
  conHistorial,
  validar({ params: esquemaParamsId }),
  controlador.obtenerTurno,
);
