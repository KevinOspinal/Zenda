// @ts-check
// Consola de Zenda (/consola): las páginas del equipo de Zenda para manejar el plan y la
// suscripción de todos los negocios. Tiene su propia sesión (stores/sesionConsola.js), aparte
// de la de un negocio: una no abre la otra.
// Son funciones puras, para probarlas fácil (tests/unit/consola.test.js).

import { coincideBusqueda } from './busqueda.js';
import { formatearPesos } from './dinero.js';
import { MENSAJES_DE_ERROR } from './errores.js';
import { esSuscripcionGuardada, nombreDelPlan, resumenDeSuscripcion } from './suscripcion.js';

/** @typedef {import('./suscripcion.js').Suscripcion} Suscripcion */
/**
 * Un negocio en la lista de la consola (GET /plataforma/negocios).
 * @typedef {object} NegocioDeLaConsola
 * @property {string} id
 * @property {string} nombre
 * @property {string} nit
 * @property {string | null} ciudad
 * @property {import('./nichos.js').TipoNegocio} [tipoNegocio] Restaurante (Zenda) o supermercado
 *   (SuperZenda).
 * @property {string} creadoEn
 * @property {Suscripcion} suscripcion
 * @property {string[]} modulos
 * @property {number | null} maxUsuarios
 * @property {{ usados: number, limite: number | null }} usuarios
 */
/** @typedef {Suscripcion['estado']} EstadoSuscripcion */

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

// ───────────────────────────── Negocios ─────────────────────────────

/** Los estados de la suscripción, en el orden de los contadores (de lo nuevo a lo urgente). */
export const ORDEN_DE_ESTADOS = /** @type {const} */ ([
  'prueba',
  'al_dia',
  'por_vencer',
  'vencida',
  'suspendida',
]);

/**
 * Cuántos negocios hay en cada estado.
 * @param {NegocioDeLaConsola[]} negocios
 * @returns {Record<EstadoSuscripcion, number>}
 */
export function conteoDeNegociosPorEstado(negocios) {
  const conteo = Object.fromEntries(ORDEN_DE_ESTADOS.map((estado) => [estado, 0]));
  for (const negocio of negocios) conteo[negocio.suscripcion.estado] += 1;
  return /** @type {Record<EstadoSuscripcion, number>} */ (conteo);
}

/**
 * Los negocios de un tipo (o de todos). Uno sin tipo (un API de antes de SuperZenda) es de
 * restaurante.
 * @param {NegocioDeLaConsola[]} negocios
 * @param {string | null} [tipo]
 */
export function negociosDelNicho(negocios, tipo = null) {
  if (!tipo) return negocios;
  return negocios.filter((negocio) => (negocio.tipoNegocio ?? 'restaurante') === tipo);
}

/**
 * Los negocios de un tipo y un estado (o todos) que coinciden con la búsqueda: parte del nombre
 * o de la ciudad (sin importar tildes ni mayúsculas) o el inicio del NIT.
 * @param {NegocioDeLaConsola[]} negocios
 * @param {{ tipo?: string | null, estado?: string | null, busqueda?: string }} filtros
 */
export function filtrarNegocios(negocios, { tipo = null, estado = null, busqueda = '' }) {
  const texto = busqueda.trim();
  const soloNumeros = texto.replace(/[\s.-]/g, '');
  return negociosDelNicho(negocios, tipo).filter((negocio) => {
    if (estado && negocio.suscripcion.estado !== estado) return false;
    if (!texto) return true;
    if (/^\d+$/.test(soloNumeros) && negocio.nit.startsWith(soloNumeros)) return true;
    return coincideBusqueda(`${negocio.nombre} ${negocio.ciudad ?? ''}`, texto);
  });
}

/**
 * Cuánto usa el negocio de su límite de usuarios, para la barra: "4 de 10", "4 · ilimitados".
 * `lleno`: ya no puede crear más (salvo cuentas de cocina). `pasado`: tiene más que el límite
 * (Zenda le bajó el límite; nadie pierde el acceso, pero no puede crear más).
 * @param {{ usados: number, limite: number | null }} usuarios
 */
export function usoDeUsuarios({ usados, limite }) {
  if (limite === null) {
    return { texto: `${usados} · ilimitados`, porcentaje: 0, lleno: false, pasado: false };
  }
  return {
    texto: `${usados} de ${limite}`,
    porcentaje: Math.min(100, Math.round((usados / limite) * 100)),
    lleno: usados >= limite,
    pasado: usados > limite,
  };
}

/**
 * Indica si el negocio tiene un plan personalizado: algo distinto a su plan (módulos agregados o
 * quitados, límite o precio propios).
 * @param {Pick<Suscripcion, 'ajustes'>} suscripcion
 */
export function tienePlanPersonalizado({ ajustes }) {
  return (
    ajustes.modulosAgregados.length > 0 ||
    ajustes.modulosQuitados.length > 0 ||
    ajustes.maxUsuarios !== null ||
    (ajustes.maxCajas ?? null) !== null ||
    ajustes.precioAcordado !== null
  );
}

/**
 * Lo que paga el negocio, en palabras: "$120.000 al mes", "$1.200.000 al año" (en la prueba,
 * lo que pagaría al mes).
 * @param {Pick<Suscripcion, 'precio' | 'cicloPago'>} suscripcion
 */
export function precioDelNegocio({ precio, cicloPago }) {
  return `${formatearPesos(precio)} ${cicloPago === 'anual' ? 'al año' : 'al mes'}`;
}

/**
 * Un movimiento de la historia del plan (la ficha de un negocio), en líneas para mostrar:
 * - un pago o un cambio: el plan de antes y el de ahora, resumidos, y la nota del pago;
 * - la creación del negocio: el plan que prueba y su dueño.
 * @param {Record<string, unknown> | null} detalle
 * @param {string} [hoy] AAAA-MM-DD en Colombia (para las fechas de los resúmenes).
 * @returns {{ nombre: string, valor: string }[]}
 */
export function lineasDelMovimiento(detalle, hoy) {
  if (!detalle) return [];
  /** @type {{ nombre: string, valor: string }[]} */
  const lineas = [];
  const { anterior, nuevo, nota, plan, dueno } = detalle;
  if (esSuscripcionGuardada(anterior)) {
    lineas.push({ nombre: 'Antes', valor: resumenDeSuscripcion(anterior, hoy) });
  }
  if (esSuscripcionGuardada(nuevo)) {
    lineas.push({ nombre: 'Ahora', valor: resumenDeSuscripcion(nuevo, hoy) });
  }
  if (typeof plan === 'string') {
    lineas.push({ nombre: 'Plan que prueba', valor: nombreDelPlan(plan) });
  }
  if (dueno && typeof dueno === 'object' && 'nombre' in dueno) {
    const { nombre, email } = /** @type {{ nombre: string, email?: string }} */ (dueno);
    lineas.push({ nombre: 'Dueño', valor: email ? `${nombre} (${email})` : nombre });
  }
  if (typeof nota === 'string' && nota) lineas.push({ nombre: 'Nota', valor: nota });
  return lineas;
}
