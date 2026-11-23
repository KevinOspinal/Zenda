// @ts-check
// Tokens de sesión.
//
// - Token de acceso: JWT firmado, de vida corta (15 minutos). Va en cada petición.
// - Refresh token: valor aleatorio de vida larga (30 días). Solo sirve para pedir un token
//   de acceso nuevo. En la base se guarda su hash, nunca el valor, para poder revocarlo.
//
// La consola de Zenda tiene sus propios tokens: el de acceso lleva `aud: consola` y no tiene
// negocio, y el refresh token empieza por `consola.`. Así un token de un negocio nunca abre la
// consola, ni uno de la consola abre las rutas de un negocio.
import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { ROLES } from '../config/roles.js';

/** @typedef {import('../config/roles.js').Rol} Rol */

/**
 * Datos del usuario autenticado que viajan dentro del token de acceso.
 * @typedef {object} DatosSesion
 * @property {string} usuarioId
 * @property {string} tenantId Negocio al que pertenece el usuario.
 * @property {Rol} rol
 * @property {number} [expiraEn] Momento en que vence el token (segundos desde 1970). Solo al verificarlo.
 */

const esquemaContenidoToken = z.object({
  sub: z.uuid(),
  tenantId: z.uuid(),
  rol: z.enum(ROLES),
  exp: z.number(),
});

/**
 * Firma un token de acceso para el usuario.
 * @param {DatosSesion} datos
 * @returns {string} JWT firmado con HS256.
 */
export function firmarTokenAcceso({ usuarioId, tenantId, rol }) {
  return jwt.sign({ tenantId, rol }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: usuarioId,
    expiresIn: env.JWT_MINUTOS * 60,
  });
}

/**
 * Verifica un token de acceso y devuelve sus datos.
 * @param {string} token
 * @returns {DatosSesion}
 * @throws {jwt.TokenExpiredError} Si el token venció.
 * @throws {Error} Si la firma o el contenido no son válidos.
 */
export function verificarTokenAcceso(token) {
  // Se fija el algoritmo para que nadie pueda enviar un token con "alg: none".
  const contenido = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  // Un token de la consola no sirve en las rutas de un negocio.
  if (typeof contenido === 'object' && contenido.aud !== undefined) {
    throw new Error('El token no es de un negocio');
  }
  const { sub, tenantId, rol, exp } = esquemaContenidoToken.parse(contenido);
  return { usuarioId: sub, tenantId, rol, expiraEn: exp };
}

/**
 * Crea un refresh token nuevo.
 *
 * El formato es `<tenantId>.<secreto>`: el negocio va al inicio porque, por Row-Level
 * Security, hay que saber el negocio antes de poder buscar la sesión en la base.
 *
 * @param {string} tenantId
 * @returns {{ token: string, tokenHash: string }} El token para el cliente y el hash para la base.
 */
export function generarRefreshToken(tenantId) {
  const secreto = randomBytes(32).toString('base64url');
  const token = `${tenantId}.${secreto}`;
  return { token, tokenHash: hashearRefreshToken(token) };
}

/**
 * Calcula el hash que se guarda en `sesiones_usuario.token_hash`.
 * SHA-256 es suficiente aquí: el token ya es aleatorio y largo, no una contraseña.
 * @param {string} token
 * @returns {string}
 */
export function hashearRefreshToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Extrae el negocio de un refresh token.
 * @param {string} token
 * @returns {string | null} UUID del negocio, o null si el formato no es válido.
 */
export function negocioDelRefreshToken(token) {
  const [tenantId, secreto] = token.split('.');
  if (!secreto || !z.uuid().safeParse(tenantId).success) {
    return null;
  }
  return tenantId;
}

// ───────────────────────────── Consola de Zenda ─────────────────────────────

/** Audiencia de los tokens de acceso de la consola. */
const AUDIENCIA_CONSOLA = 'consola';

/** Inicio de los refresh tokens de la consola. */
const PREFIJO_REFRESH_CONSOLA = 'consola.';

/**
 * Datos de la cuenta de Zenda que viajan dentro del token de acceso de la consola.
 * @typedef {object} DatosSesionConsola
 * @property {string} cuentaId
 * @property {number} [expiraEn] Momento en que vence el token (segundos desde 1970). Solo al verificarlo.
 */

const esquemaContenidoTokenConsola = z.object({
  sub: z.uuid(),
  aud: z.literal(AUDIENCIA_CONSOLA),
  exp: z.number(),
});

/**
 * Firma un token de acceso de la consola. Dura lo mismo que el de los negocios (JWT_MINUTOS).
 * @param {{ cuentaId: string }} datos
 * @returns {string} JWT firmado con HS256.
 */
export function firmarTokenConsola({ cuentaId }) {
  return jwt.sign({}, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: cuentaId,
    audience: AUDIENCIA_CONSOLA,
    expiresIn: env.JWT_MINUTOS * 60,
  });
}

/**
 * Verifica un token de acceso de la consola y devuelve sus datos.
 * @param {string} token
 * @returns {DatosSesionConsola}
 * @throws {jwt.TokenExpiredError} Si el token venció.
 * @throws {Error} Si la firma o el contenido no son válidos (por ejemplo, un token de negocio).
 */
export function verificarTokenConsola(token) {
  const contenido = jwt.verify(token, env.JWT_SECRET, {
    algorithms: ['HS256'],
    audience: AUDIENCIA_CONSOLA,
  });
  const { sub, exp } = esquemaContenidoTokenConsola.parse(contenido);
  return { cuentaId: sub, expiraEn: exp };
}

/**
 * Crea un refresh token de la consola: `consola.<secreto>`.
 * @returns {{ token: string, tokenHash: string }} El token para el cliente y el hash para la base.
 */
export function generarRefreshTokenConsola() {
  const token = `${PREFIJO_REFRESH_CONSOLA}${randomBytes(32).toString('base64url')}`;
  return { token, tokenHash: hashearRefreshToken(token) };
}

/**
 * Indica si un refresh token tiene la forma de los de la consola.
 * @param {string} token
 */
export function esRefreshTokenConsola(token) {
  return token.startsWith(PREFIJO_REFRESH_CONSOLA) && token.length > PREFIJO_REFRESH_CONSOLA.length;
}
