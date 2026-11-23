// @ts-check
// Pruebas de la lógica de la consola de Zenda: qué rutas son suyas, a dónde lleva a cada quien
// y los mensajes de su ingreso.
import { describe, expect, it } from 'vitest';
import {
  INGRESO_CONSOLA,
  INICIO_CONSOLA,
  MENSAJES_CONSOLA,
  esRutaDeConsola,
  estaEnLaSeccion,
  mensajeDelIngresoAConsola,
  motivoDelCierreDeConsola,
  redireccionDeConsola,
} from '../../app/utils/consola.js';
import { ErrorApi } from '../../app/utils/errores.js';

/**
 * @param {number} status
 * @param {string} codigo
 */
const errorApi = (status, codigo) =>
  new ErrorApi({ status, codigo, mensaje: `mensaje de ${codigo}` });

describe('rutas de la consola', () => {
  it('son /consola y lo que está debajo, nada más', () => {
    expect(esRutaDeConsola('/consola')).toBe(true);
    expect(esRutaDeConsola('/consola/negocios/123')).toBe(true);
    expect(esRutaDeConsola('/consolas')).toBe(false);
    expect(esRutaDeConsola('/admin/configuracion')).toBe(false);
  });

  it('una página interna está en su sección, pero no en otra que empiece igual', () => {
    expect(estaEnLaSeccion('/consola/negocios', '/consola/negocios')).toBe(true);
    expect(estaEnLaSeccion('/consola/negocios/abc', '/consola/negocios')).toBe(true);
    expect(estaEnLaSeccion('/admin/mesas', '/admin/me')).toBe(false);
  });
});

describe('a dónde lleva la consola', () => {
  it('sin sesión de la consola, solo se ve su ingreso', () => {
    expect(redireccionDeConsola({ ruta: '/consola/planes', activa: false })).toBe(INGRESO_CONSOLA);
    expect(redireccionDeConsola({ ruta: INGRESO_CONSOLA, publica: true, activa: false })).toBe(
      null,
    );
  });

  it('con sesión, el ingreso y la raíz llevan a los negocios', () => {
    expect(redireccionDeConsola({ ruta: INGRESO_CONSOLA, publica: true, activa: true })).toBe(
      INICIO_CONSOLA,
    );
    expect(redireccionDeConsola({ ruta: '/consola', activa: true })).toBe(INICIO_CONSOLA);
    expect(redireccionDeConsola({ ruta: '/consola/historial', activa: true })).toBe(null);
  });
});

describe('mensajes del ingreso a la consola', () => {
  it('sin NIT: "correo o contraseña", y la consola apagada lo dice', () => {
    expect(mensajeDelIngresoAConsola(errorApi(401, 'CREDENCIALES_INVALIDAS'))).toBe(
      'Correo o contraseña incorrectos.',
    );
    expect(mensajeDelIngresoAConsola(errorApi(404, 'NOT_FOUND'))).toBe(
      MENSAJES_CONSOLA.NO_DISPONIBLE,
    );
  });

  it('los demás errores conservan su mensaje amable', () => {
    expect(mensajeDelIngresoAConsola(errorApi(423, 'CUENTA_BLOQUEADA'))).toBe(
      'mensaje de CUENTA_BLOQUEADA',
    );
    expect(mensajeDelIngresoAConsola('raro')).toBe(
      'Algo salió mal de nuestro lado. Intenta de nuevo.',
    );
  });

  it('una sesión que llegó a su hora terminó por el tiempo; antes, porque se cerró', () => {
    const ahora = Date.parse('2026-11-24T12:00:00Z');

    expect(motivoDelCierreDeConsola('2026-11-24T11:59:00Z', ahora)).toBe(
      MENSAJES_CONSOLA.SESION_VENCIDA,
    );
    expect(motivoDelCierreDeConsola('2026-11-24T20:00:00Z', ahora)).toBe(
      MENSAJES_CONSOLA.SESION_TERMINADA,
    );
    expect(motivoDelCierreDeConsola(null, ahora)).toBe(MENSAJES_CONSOLA.SESION_TERMINADA);
  });
});
