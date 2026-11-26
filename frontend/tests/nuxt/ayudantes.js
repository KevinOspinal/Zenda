// @ts-check
// Piezas compartidas por las pruebas que simulan el backend.
import { mountSuspended } from '@nuxt/test-utils/runtime';
import { UApp } from '#components';
import { defineComponent, h } from 'vue';

/**
 * Monta un componente dentro de <UApp>, como en la app real: sus tooltips lo necesitan.
 * @param {any} componente
 * @param {Record<string, unknown>} [props]
 */
export const montarEnLaApp = (componente, props = {}) =>
  mountSuspended(defineComponent({ render: () => h(UApp, null, () => h(componente, props)) }));

export const USUARIO = Object.freeze({
  id: 'u1',
  nombre: 'Laura Mesa',
  email: 'laura@laindustria.test',
  rol: 'mesero',
});

export const NEGOCIO = Object.freeze({ id: 'n1', nombre: 'La Industria', nit: '900111222' });

/**
 * Sesión como la entrega el API (login, refresh, registro).
 * @param {string} numero Para distinguir un token de otro: "1", "2"...
 * @param {object} [usuario]
 */
export const sesionDelApi = (numero, usuario = USUARIO) => ({
  tokenAcceso: `acceso-${numero}`,
  refreshToken: `n1.refresh-${numero}`,
  expiraEnSegundos: 900,
  usuario,
});

export const CUENTA_ZENDA = Object.freeze({
  id: 'z1',
  nombre: 'Kevin Acevedo',
  email: 'kevin@zenda.test',
});

/**
 * Sesión de la consola de Zenda como la entrega el API (ingreso y renovación).
 * @param {string} numero Para distinguir un token de otro: "1", "2"...
 * @param {string} [sesionHasta] Cuándo termina la sesión (ISO 8601).
 */
export const sesionDeConsola = (numero, sesionHasta = '2099-01-01T00:00:00.000Z') => ({
  tokenAcceso: `consola-acceso-${numero}`,
  refreshToken: `consola.refresh-${numero}`,
  expiraEnSegundos: 900,
  sesionHasta,
  cuenta: CUENTA_ZENDA,
});

/**
 * Error como lo lanza $fetch cuando el API responde con un código de error.
 * @param {number} status
 * @param {string} code
 * @param {Record<string, string>} [encabezados]
 */
export function errorDelApi(status, code, encabezados = {}) {
  const cuerpo = { error: { code, message: `mensaje técnico de ${code}` } };
  return Object.assign(new Error(code), {
    data: cuerpo,
    response: { status, _data: cuerpo, headers: new Headers(encabezados) },
  });
}

/** Error como lo lanza $fetch cuando no hay conexión (sin respuesta). */
export const errorDeRed = () => Object.assign(new Error('fetch failed'), { response: undefined });

/**
 * Programa un $fetch simulado: cada ruta responde con una función.
 * @param {import('vitest').Mock} fetchFalso El mock que reemplaza a $fetch (mockNuxtImport).
 * @param {Record<string, (opciones: any) => any>} rutas Claves como "POST /auth/login".
 */
export function simularBackend(fetchFalso, rutas) {
  fetchFalso.mockImplementation(async (ruta, opciones = {}) => {
    const responder = rutas[`${opciones.method ?? 'GET'} ${ruta}`];
    if (!responder) throw new Error(`Ruta no simulada: ${ruta}`);
    return responder(opciones);
  });
  return fetchFalso;
}
