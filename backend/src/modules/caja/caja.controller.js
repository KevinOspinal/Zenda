// @ts-check
// Controladores de la caja.
import { obtenerSesion } from '../../middlewares/auth.js';
import { EVENTOS, emitirANegocio } from '../../sockets/eventos.js';
import * as servicio from './caja.service.js';

/**
 * POST /caja/abrir → 201
 * @type {import('express').RequestHandler}
 */
export async function abrir(_req, res) {
  const sesion = obtenerSesion(res);
  const turno = await servicio.abrirTurno(sesion, res.locals.entrada.body);
  // Los meseros ya pueden tomar pedidos. No se envían montos: el mesero no los necesita. En un
  // supermercado va la caja: cada equipo atiende solo los avisos de la suya.
  emitirANegocio(sesion.tenantId, EVENTOS.CAJA_ABIERTA, {
    turnoId: turno.id,
    cajaId: turno.cajaId,
    abiertoEn: turno.abiertoEn,
    abiertoPor: turno.abiertoPor,
  });
  res.status(201).json(turno);
}

/**
 * GET /caja/estado (todos los roles, sin montos)
 * @type {import('express').RequestHandler}
 */
export async function estado(_req, res) {
  res.json(await servicio.obtenerEstadoCaja(obtenerSesion(res), res.locals.entrada.query));
}

/**
 * GET /caja/actual
 * @type {import('express').RequestHandler}
 */
export async function actual(_req, res) {
  res.json(await servicio.obtenerTurnoActual(obtenerSesion(res), res.locals.entrada.query));
}

/**
 * POST /caja/cerrar
 * @type {import('express').RequestHandler}
 */
export async function cerrar(_req, res) {
  const sesion = obtenerSesion(res);
  const turno = await servicio.cerrarTurno(sesion, res.locals.entrada.body);
  // No se envía el arqueo: es información solo para quien maneja la caja.
  emitirANegocio(sesion.tenantId, EVENTOS.CAJA_CERRADA, {
    turnoId: turno.id,
    cajaId: turno.cajaId,
    cerradoEn: turno.cerradoEn,
  });
  res.json(turno);
}

/**
 * POST /caja/movimientos → 201 (SuperZenda: retiro, egreso o abrir el cajón)
 * @type {import('express').RequestHandler}
 */
export async function registrarMovimiento(_req, res) {
  const movimiento = await servicio.registrarMovimiento(
    obtenerSesion(res),
    res.locals.entrada.body,
  );
  res.status(201).json(movimiento);
}

/**
 * GET /caja/turnos
 * @type {import('express').RequestHandler}
 */
export async function listarTurnos(_req, res) {
  res.json(await servicio.listarTurnos(obtenerSesion(res)));
}

/**
 * GET /caja/turnos/:id
 * @type {import('express').RequestHandler}
 */
export async function obtenerTurno(_req, res) {
  res.json(await servicio.obtenerTurno(obtenerSesion(res), res.locals.entrada.params.id));
}
