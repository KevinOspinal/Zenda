// @ts-check
// Consola de Zenda (/consola): las páginas del equipo de Zenda para manejar el plan y la
// suscripción de todos los negocios. Tiene su propia sesión (stores/sesionConsola.js), aparte
// de la de un negocio: una no abre la otra.
// Son funciones puras, para probarlas fácil (tests/unit/consola.test.js).

import { MENSAJES_DE_ERROR } from './errores.js';

/** Donde empieza la consola. */
export const RUTA_CONSOLA = '/consola';

/** El ingreso de la consola. */
export const INGRESO_CONSOLA = '/consola/ingresar';

/** A donde llega una cuenta de Zenda al ingresar. */
export const INICIO_CONSOLA = '/consola/negocios';

/**
 * Secciones de la consola, en el orden de la navegación. Tienen la misma forma que las del
 * negocio (utils/roles.js) para usar la misma barra lateral y la misma navegación inferior.
 * @type {readonly { id: string, etiqueta: string, icono: string, ruta: string }[]}
 */
export const SECCIONES_CONSOLA = Object.freeze([
  { id: 'negocios', etiqueta: 'Negocios', icono: 'i-lucide-store', ruta: '/consola/negocios' },
  { id: 'planes', etiqueta: 'Planes', icono: 'i-lucide-layers', ruta: '/consola/planes' },
  { id: 'historial', etiqueta: 'Historial', icono: 'i-lucide-history', ruta: '/consola/historial' },
]);

/** Mensajes del ingreso de la consola que no son los del negocio. */
export const MENSAJES_CONSOLA = Object.freeze({
  // Se ingresa sin NIT: el mensaje del negocio ("NIT, correo o contraseña…") confundiría.
  CREDENCIALES_INVALIDAS: 'Correo o contraseña incorrectos.',
  // Con la consola apagada (CONSOLA_HABILITADA), sus rutas responden 404.
  NO_DISPONIBLE: 'La consola de Zenda no está disponible en este servidor.',
  // La sesión dura unas horas desde el ingreso (CONSOLA_SESION_HORAS) y renovar no la alarga.
  SESION_VENCIDA:
    'Tu sesión de la consola terminó: por seguridad, dura unas horas desde que ingresas.',
  SESION_TERMINADA: MENSAJES_DE_ERROR.REFRESH_INVALIDO,
});

/**
 * Indica si una ruta es de la consola.
 * @param {string} ruta
 */
export function esRutaDeConsola(ruta) {
  return ruta === RUTA_CONSOLA || ruta.startsWith(`${RUTA_CONSOLA}/`);
}

/**
 * Indica si la página actual está dentro de una sección: la sección misma o una página suya,
 * por ejemplo la ficha de un negocio (/consola/negocios/…) está en Negocios.
 * @param {string} ruta La página actual.
 * @param {string} rutaDeLaSeccion
 */
export function estaEnLaSeccion(ruta, rutaDeLaSeccion) {
  return ruta === rutaDeLaSeccion || ruta.startsWith(`${rutaDeLaSeccion}/`);
}

/**
 * A dónde hay que llevar a quien va a una página de la consola, o null si puede estar ahí.
 * - Sin sesión de la consola: solo el ingreso.
 * - Con sesión: el ingreso y la raíz (/consola) llevan a los negocios.
 * @param {{ ruta: string, publica?: boolean, activa: boolean }} datos
 * @returns {string | null}
 */
export function redireccionDeConsola({ ruta, publica = false, activa }) {
  if (!activa) return publica ? null : INGRESO_CONSOLA;
  if (publica || ruta === RUTA_CONSOLA) return INICIO_CONSOLA;
  return null;
}

/**
 * Mensaje para un error al ingresar a la consola (ver MENSAJES_CONSOLA). Los demás usan el
 * mensaje amable de siempre (utils/errores.js).
 * @param {unknown} error
 */
export function mensajeDelIngresoAConsola(error) {
  if (!(error instanceof Error)) return MENSAJES_DE_ERROR.INTERNAL_ERROR;
  const { codigo, status } = /** @type {{ codigo?: string, status?: number }} */ (error);
  if (codigo === 'CREDENCIALES_INVALIDAS') return MENSAJES_CONSOLA.CREDENCIALES_INVALIDAS;
  if (status === 404) return MENSAJES_CONSOLA.NO_DISPONIBLE;
  return error.message;
}

/**
 * Por qué terminó una sesión de la consola que el backend ya no renueva: si pasó la hora en
 * que terminaba, porque se cumplieron las 12 horas; si no, porque se cerró (otra pestaña, la
 * cuenta se desactivó o se usó un token robado).
 * @param {string | null} sesionHasta ISO 8601.
 * @param {number} [ahora] Milisegundos. Por defecto, ahora.
 */
export function motivoDelCierreDeConsola(sesionHasta, ahora = Date.now()) {
  if (sesionHasta && Date.parse(sesionHasta) <= ahora) return MENSAJES_CONSOLA.SESION_VENCIDA;
  return MENSAJES_CONSOLA.SESION_TERMINADA;
}
