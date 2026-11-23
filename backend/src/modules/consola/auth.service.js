// @ts-check
// Ingreso a la consola de Zenda: iniciar sesión con el correo y la contraseña de una cuenta de
// Zenda, renovar el token de acceso y cerrar sesión.
//
// Funciona como el ingreso de los negocios (mismos intentos antes del bloqueo, rotación del
// refresh token y cierre de todas las sesiones si un token rotado vuelve a llegar), con dos
// diferencias:
// - No hay negocio: las cuentas y sus sesiones son tablas de Zenda (sin RLS).
// - La sesión dura un tiempo fijo desde el ingreso (CONSOLA_SESION_HORAS, 12 horas por
//   defecto): renovar el token no la alarga. La consola maneja todos los negocios, así que se
//   vuelve a ingresar cada día.
import { env } from '../../config/env.js';
import { HASH_FICTICIO, verificarContrasena } from '../../lib/contrasenas.js';
import { prisma } from '../../lib/db.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import {
  esRefreshTokenConsola,
  firmarTokenConsola,
  generarRefreshTokenConsola,
  hashearRefreshToken,
} from '../../lib/tokens.js';
import { MAXIMO_INTENTOS_FALLIDOS, MINUTOS_DE_BLOQUEO } from '../auth/auth.service.js';

/** @typedef {Parameters<Parameters<typeof prisma.$transaction>[0]>[0]} Transaccion */

/**
 * @typedef {object} SesionDeConsola
 * @property {string} tokenAcceso JWT de vida corta para enviar en cada petición.
 * @property {string} refreshToken Para pedir un token de acceso nuevo mientras dure la sesión.
 * @property {number} expiraEnSegundos Vida del token de acceso.
 * @property {string} sesionHasta Cuándo termina la sesión (ISO 8601): después hay que ingresar.
 * @property {{ id: string, nombre: string, email: string }} cuenta
 */

/**
 * Inicia sesión en la consola. Todos los errores de credenciales devuelven el mismo mensaje,
 * sin decir si falló el correo o la contraseña.
 * @param {{ email: string, password: string }} credenciales
 * @returns {Promise<SesionDeConsola>}
 * @throws {AppError} 401 si las credenciales no son válidas; 423 si la cuenta está bloqueada.
 */
export async function iniciarSesionConsola({ email, password }) {
  // La transacción devuelve el error en lugar de lanzarlo: así se guarda el intento fallido.
  const resultado = await prisma.$transaction(async (tx) => {
    // 1. Buscar la cuenta. Si no existe o está desactivada, se verifica igual contra un hash
    //    ficticio para que la respuesta tarde lo mismo.
    const cuenta = await tx.cuentaZenda.findUnique({ where: { email } });
    if (!cuenta || !cuenta.activa) {
      await verificarContrasena(HASH_FICTICIO, password);
      return { error: errorCredenciales() };
    }

    // 2. Una cuenta bloqueada no entra, ni siquiera con la contraseña correcta.
    if (cuenta.bloqueadaHasta && cuenta.bloqueadaHasta > new Date()) {
      return { error: errorCuentaBloqueada() };
    }

    // 3. Contraseña incorrecta: sumar el intento y bloquear si llegó al máximo.
    if (!(await verificarContrasena(cuenta.passwordHash, password))) {
      await registrarIntentoFallido(tx, cuenta.id);
      return { error: errorCredenciales() };
    }

    // 4. Contraseña correcta: reiniciar el contador y abrir la sesión.
    await tx.cuentaZenda.update({
      where: { id: cuenta.id },
      data: { intentosFallidos: 0, bloqueadaHasta: null, ultimoIngreso: new Date() },
    });
    const sesionHasta = new Date(Date.now() + env.CONSOLA_SESION_HORAS * 60 * 60 * 1000);
    return { sesion: await crearSesionConsola(tx, cuenta, sesionHasta) };
  });

  if (resultado.error) throw resultado.error;
  return resultado.sesion;
}

/**
 * Entrega un token de acceso nuevo a cambio de un refresh token válido de la consola.
 * Cada refresh token se usa una sola vez (rotación); el nuevo vence cuando termina la sesión.
 * Si alguien presenta un token ya rotado, probablemente fue robado: se cierran todas las
 * sesiones de esa cuenta.
 * @param {string} refreshToken
 * @returns {Promise<SesionDeConsola>}
 * @throws {AppError} 401 si el token no es válido, venció o fue revocado.
 */
export async function renovarSesionConsola(refreshToken) {
  // 1. Un refresh token de un negocio no sirve aquí.
  if (!esRefreshTokenConsola(refreshToken)) throw errorRefreshInvalido();

  const resultado = await prisma.$transaction(async (tx) => {
    const ahora = new Date();
    const sesion = await tx.sesionZenda.findUnique({
      where: { tokenHash: hashearRefreshToken(refreshToken) },
      include: { cuenta: true },
    });
    if (!sesion) return { error: errorRefreshInvalido() };

    // 2. Token ya rotado que vuelve a llegar: se cierran todas las sesiones de la cuenta.
    if (sesion.revocadaEn && sesion.rotada) {
      await revocarSesionesDeLaCuenta(tx, sesion.cuentaId);
      logger.warn(
        { cuentaZendaId: sesion.cuentaId },
        'Refresh token de la consola reutilizado: se cerraron todas las sesiones de la cuenta',
      );
      return { error: errorRefreshInvalido() };
    }

    // 3. Token cerrado, sesión terminada o cuenta desactivada.
    if (sesion.revocadaEn || sesion.expiraEn <= ahora || !sesion.cuenta.activa) {
      return { error: errorRefreshInvalido() };
    }

    // 4. Revocar el token usado. La condición `revocadaEn: null` evita que dos peticiones
    //    simultáneas con el mismo token obtengan cada una una sesión nueva.
    const revocadas = await tx.sesionZenda.updateMany({
      where: { id: sesion.id, revocadaEn: null },
      data: { revocadaEn: ahora, rotada: true },
    });
    if (revocadas.count !== 1) return { error: errorRefreshInvalido() };

    // 5. El token nuevo termina cuando termina la sesión: renovar no la alarga.
    return { sesion: await crearSesionConsola(tx, sesion.cuenta, sesion.expiraEn) };
  });

  if (resultado.error) throw resultado.error;
  return resultado.sesion;
}

/**
 * Cierra la sesión revocando el refresh token. Si no existe no hace nada: cerrar sesión dos
 * veces no es un error.
 * @param {string} refreshToken
 */
export async function cerrarSesionConsola(refreshToken) {
  if (!esRefreshTokenConsola(refreshToken)) return;
  await prisma.sesionZenda.updateMany({
    where: { tokenHash: hashearRefreshToken(refreshToken), revocadaEn: null },
    data: { revocadaEn: new Date() },
  });
}

/**
 * Datos de la cuenta de Zenda autenticada.
 * @param {string} cuentaId
 */
export async function obtenerCuentaConsola(cuentaId) {
  const cuenta = await prisma.cuentaZenda.findUnique({
    where: { id: cuentaId },
    select: { id: true, nombre: true, email: true, ultimoIngreso: true },
  });
  // autenticarConsola ya revisó que exista y esté activa; esto cubre una carrera.
  if (!cuenta) throw new AppError(401, 'NO_AUTENTICADO', 'Debe iniciar sesión en la consola');
  return { cuenta };
}

/**
 * Cierra todas las sesiones abiertas de una cuenta de Zenda.
 * @param {Transaccion | typeof prisma} cliente
 * @param {string} cuentaId
 */
export async function revocarSesionesDeLaCuenta(cliente, cuentaId) {
  await cliente.sesionZenda.updateMany({
    where: { cuentaId, revocadaEn: null },
    data: { revocadaEn: new Date() },
  });
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * Guarda el hash de un refresh token nuevo y firma el token de acceso.
 * @param {Transaccion} tx
 * @param {{ id: string, nombre: string, email: string }} cuenta
 * @param {Date} sesionHasta Cuándo termina la sesión.
 * @returns {Promise<SesionDeConsola>}
 */
async function crearSesionConsola(tx, cuenta, sesionHasta) {
  const { token, tokenHash } = generarRefreshTokenConsola();
  await tx.sesionZenda.create({ data: { cuentaId: cuenta.id, tokenHash, expiraEn: sesionHasta } });
  return {
    tokenAcceso: firmarTokenConsola({ cuentaId: cuenta.id }),
    refreshToken: token,
    expiraEnSegundos: env.JWT_MINUTOS * 60,
    sesionHasta: sesionHasta.toISOString(),
    cuenta: { id: cuenta.id, nombre: cuenta.nombre, email: cuenta.email },
  };
}

/**
 * Suma un intento fallido y, si llegó al máximo, bloquea la cuenta temporalmente.
 * @param {Transaccion} tx
 * @param {string} cuentaId
 */
async function registrarIntentoFallido(tx, cuentaId) {
  // `increment` suma en la base, así dos intentos simultáneos no se pisan.
  const cuenta = await tx.cuentaZenda.update({
    where: { id: cuentaId },
    data: { intentosFallidos: { increment: 1 } },
  });
  if (cuenta.intentosFallidos < MAXIMO_INTENTOS_FALLIDOS) return;

  await tx.cuentaZenda.update({
    where: { id: cuentaId },
    data: {
      intentosFallidos: 0,
      bloqueadaHasta: new Date(Date.now() + MINUTOS_DE_BLOQUEO * 60 * 1000),
    },
  });
  logger.warn({ cuentaZendaId: cuentaId }, 'Cuenta de Zenda bloqueada por intentos fallidos');
}

function errorCredenciales() {
  return new AppError(401, 'CREDENCIALES_INVALIDAS', 'Correo o contraseña incorrectos');
}

function errorCuentaBloqueada() {
  return new AppError(
    423,
    'CUENTA_BLOQUEADA',
    `Demasiados intentos fallidos. Intente de nuevo en ${MINUTOS_DE_BLOQUEO} minutos`,
  );
}

function errorRefreshInvalido() {
  return new AppError(401, 'REFRESH_INVALIDO', 'La sesión no es válida; inicie sesión de nuevo');
}
