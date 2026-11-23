// @ts-check
// Middlewares de la consola de Zenda (rutas /plataforma).
//
// - soloConConsola: si la consola está apagada (CONSOLA_HABILITADA), sus rutas responden 404
//   como si no existieran.
// - autenticarConsola: exige el token de acceso de la consola. Un token de un negocio no sirve
//   (ver src/lib/tokens.js). Además revisa en cada petición que la cuenta siga activa: la
//   consola maneja todos los negocios, así que desactivar una cuenta la saca de inmediato.
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../lib/db.js';
import { AppError } from '../lib/errors.js';
import { verificarTokenConsola } from '../lib/tokens.js';

/**
 * La cuenta de Zenda que hace la petición.
 * @typedef {object} CuentaDeLaConsola
 * @property {string} cuentaId
 * @property {string} nombre
 */

/**
 * Indica si la consola está encendida. Si la variable CONSOLA_HABILITADA no se definió, está
 * encendida en desarrollo y en pruebas, y apagada en producción.
 * @param {{ CONSOLA_HABILITADA?: boolean, NODE_ENV: string }} configuracion
 */
export function consolaHabilitada(configuracion = env) {
  return configuracion.CONSOLA_HABILITADA ?? configuracion.NODE_ENV !== 'production';
}

/**
 * Con la consola apagada, responde 404 igual que una ruta que no existe. Va primero en cada
 * router de la consola.
 * @type {import('express').RequestHandler}
 */
export function soloConConsola(req, _res, next) {
  if (!consolaHabilitada()) {
    next(new AppError(404, 'NOT_FOUND', `Ruta no encontrada: ${req.method} ${req.originalUrl}`));
    return;
  }
  next();
}

/**
 * Exige el token de acceso de la consola en `Authorization: Bearer <token>` y una cuenta de
 * Zenda activa. Deja la cuenta en `res.locals.cuentaZenda`.
 * @type {import('express').RequestHandler & { sesionDeConsola: true }}
 */
export const autenticarConsola = Object.assign(
  /** @type {import('express').RequestHandler} */
  async (req, res, next) => {
    // 1. Leer el token del encabezado.
    const [tipo, token] = (req.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) {
      next(new AppError(401, 'NO_AUTENTICADO', 'Debe iniciar sesión en la consola'));
      return;
    }

    // 2. Verificar firma, vencimiento y que sea de la consola.
    /** @type {string} */
    let cuentaId;
    try {
      ({ cuentaId } = verificarTokenConsola(token));
    } catch (error) {
      if (error instanceof jwt.TokenExpiredError) {
        next(new AppError(401, 'TOKEN_EXPIRADO', 'La sesión expiró'));
        return;
      }
      next(new AppError(401, 'TOKEN_INVALIDO', 'Token de acceso inválido'));
      return;
    }

    // 3. La cuenta tiene que seguir activa. La tabla es de Zenda (sin RLS).
    const cuenta = await prisma.cuentaZenda.findUnique({
      where: { id: cuentaId },
      select: { id: true, nombre: true, activa: true },
    });
    if (!cuenta?.activa) {
      next(new AppError(401, 'NO_AUTENTICADO', 'Debe iniciar sesión en la consola'));
      return;
    }

    /** @type {CuentaDeLaConsola} */
    const cuentaZenda = { cuentaId: cuenta.id, nombre: cuenta.nombre };
    res.locals.cuentaZenda = cuentaZenda;
    next();
  },
  // A la vista para que la prueba de la documentación revise qué rutas son de la consola.
  { sesionDeConsola: /** @type {const} */ (true) },
);

/**
 * Devuelve la cuenta de Zenda autenticada. Usar solo en rutas protegidas con autenticarConsola.
 * @param {import('express').Response} res
 * @returns {CuentaDeLaConsola}
 */
export function obtenerCuentaZenda(res) {
  const cuenta = res.locals.cuentaZenda;
  if (!cuenta) {
    // Si pasa esto, a la ruta le falta autenticarConsola: es un error de programación.
    throw new Error('Ruta de la consola sin el middleware autenticarConsola');
  }
  return cuenta;
}
