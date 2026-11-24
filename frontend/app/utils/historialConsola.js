// @ts-check
// Historial de la consola de Zenda (GET /plataforma/historial): qué hizo cada cuenta de Zenda
// y cuándo, en frases ("Kevin registró un pago · La Industria"), agrupado por día, con lo de
// antes y lo de ahora de cada registro.
// Son funciones puras, para probarlas fácil (tests/unit/historialConsola.test.js).

import { lineasDelMovimiento } from './consola.js';
import { formatearPesos } from './dinero.js';
import { ACCIONES_AUDITORIA } from './estados.js';
import { diaEnColombia } from './fechas.js';
import { cambiosDeModulos, listaDeModulos } from './modulos.js';
import { cajasDelPlan, usuariosDelPlan } from './planesConsola.js';
import { formatearFechaDelPlan } from './suscripcion.js';

/**
 * Un registro como lo entrega GET /plataforma/historial.
 * @typedef {object} RegistroDelHistorial
 * @property {string} id
 * @property {string} fecha
 * @property {string} accion
 * @property {'planes' | 'tenants' | 'cuentas_zenda'} entidad
 * @property {string | null} entidadId
 * @property {string | null} entidadNombre El negocio, el plan o la cuenta; null si ya no existe.
 * @property {Record<string, unknown> | null} detalle
 * @property {{ id: string, nombre: string }} cuenta Quién lo hizo.
 */

/**
 * Una línea del detalle: un valor, o lo de antes y lo de ahora.
 * @typedef {{ nombre: string, valor?: string, antes?: string, ahora?: string }} LineaDelRegistro
 */

/** Apariencia (para ChipEstado y el ícono) de lo que solo hace la consola. */
const ACCIONES_DE_LA_CONSOLA = Object.freeze({
  crear_plan: { etiqueta: 'Plan creado', color: 'success', icono: 'i-lucide-layers' },
  editar_plan: { etiqueta: 'Plan editado', color: 'info', icono: 'i-lucide-pencil' },
  crear_cuenta_zenda: {
    etiqueta: 'Cuenta de Zenda',
    color: 'neutral',
    icono: 'i-lucide-shield-plus',
  },
  cambiar_cuenta_zenda: {
    etiqueta: 'Cuenta de Zenda',
    color: 'neutral',
    icono: 'i-lucide-shield-alert',
  },
});

/**
 * Los tipos de registro para el filtro, con lo que se le pide al API para cada uno.
 * @type {readonly { value: string, label: string, filtro: Record<string, string> }[]}
 */
export const TIPOS_DEL_HISTORIAL = Object.freeze([
  { value: 'todo', label: 'Todo', filtro: {} },
  { value: 'pagos', label: 'Pagos', filtro: { accion: 'registrar_pago_suscripcion' } },
  {
    value: 'cambios',
    label: 'Cambios al plan de un negocio',
    filtro: { accion: 'cambiar_suscripcion' },
  },
  { value: 'negocios', label: 'Negocios creados', filtro: { accion: 'crear_negocio' } },
  { value: 'planes', label: 'Planes creados y editados', filtro: { entidad: 'planes' } },
  { value: 'cuentas', label: 'Cuentas de Zenda', filtro: { entidad: 'cuentas_zenda' } },
]);

/** Cuántos registros trae el API como máximo (los más recientes). */
export const MAXIMO_DEL_HISTORIAL = 200;

/**
 * Apariencia de un registro (color, ícono y etiqueta).
 * @param {string} accion
 * @returns {import('./estados.js').Apariencia}
 */
export function aparienciaDelRegistro(accion) {
  return (
    ACCIONES_DE_LA_CONSOLA[/** @type {keyof typeof ACCIONES_DE_LA_CONSOLA} */ (accion)] ??
    ACCIONES_AUDITORIA[accion] ?? { etiqueta: accion, color: 'neutral', icono: 'i-lucide-history' }
  );
}

/**
 * Qué se hizo, en palabras, para la frase "Kevin registró un pago · La Industria".
 * Las cuentas de Zenda se crean y se cambian con el script del servidor: no las hace nadie
 * desde la consola.
 * @param {Pick<RegistroDelHistorial, 'accion' | 'detalle'>} registro
 */
export function queSeHizo({ accion, detalle }) {
  switch (accion) {
    case 'crear_negocio':
      return 'creó el negocio';
    case 'registrar_pago_suscripcion':
      return 'registró un pago de';
    case 'cambiar_suscripcion':
      return 'cambió el plan de';
    case 'crear_plan':
      return 'creó el plan';
    case 'editar_plan': {
      const despues = /** @type {Record<string, unknown> | undefined} */ (detalle?.despues);
      if (despues?.archivado === true) return 'archivó el plan';
      if (despues?.archivado === false) return 'volvió a ofrecer el plan';
      return 'editó el plan';
    }
    case 'crear_cuenta_zenda':
      return 'recibió su cuenta de Zenda';
    case 'cambiar_cuenta_zenda':
      return detalle?.cambio === 'desactivar'
        ? 'quedó con su cuenta desactivada'
        : 'cambió su contraseña';
    default:
      return aparienciaDelRegistro(accion).etiqueta.toLowerCase();
  }
}

/**
 * A dónde lleva lo afectado: la ficha del negocio o los planes. Nada si ya no existe o si es
 * una cuenta de Zenda (no tienen página).
 * @param {Pick<RegistroDelHistorial, 'entidad' | 'entidadId' | 'entidadNombre'>} registro
 */
export function enlaceDelRegistro({ entidad, entidadId, entidadNombre }) {
  if (!entidadId || entidadNombre === null) return null;
  if (entidad === 'tenants') return `/consola/negocios/${entidadId}`;
  if (entidad === 'planes') return '/consola/planes';
  return null;
}

/**
 * Sobre qué fue, para la frase: el nombre del negocio, del plan o de la cuenta. Si ya no existe,
 * el nombre que quedó en el registro (o la clave del plan) y que ya no existe. Nada si la cuenta
 * es la misma que lo hizo ("Sara recibió su cuenta de Zenda").
 * @param {Pick<RegistroDelHistorial, 'entidad' | 'entidadId' | 'entidadNombre' | 'detalle' | 'cuenta'>} registro
 */
export function sobreQueDelRegistro({ entidad, entidadId, entidadNombre, detalle, cuenta }) {
  if (entidad === 'cuentas_zenda' && entidadId === cuenta.id) return null;
  if (entidadNombre !== null) return entidadNombre;
  const delPlan = /** @type {{ nombre?: unknown } | undefined} */ (detalle?.plan);
  const nombre =
    (typeof detalle?.nombre === 'string' && detalle.nombre) ||
    (typeof delPlan?.nombre === 'string' && delPlan.nombre) ||
    (entidad === 'planes' && entidadId) ||
    '';
  return nombre ? `${nombre} (ya no existe)` : '(ya no existe)';
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/**
 * Cómo se llama un día en el historial: "Hoy", "Ayer" o "lunes 23 de noviembre".
 * @param {string} dia AAAA-MM-DD en Colombia.
 * @param {string} hoy AAAA-MM-DD en Colombia.
 */
export function tituloDelDia(dia, hoy) {
  if (dia === hoy) return 'Hoy';
  // Al mediodía UTC el día no cambia por la zona horaria.
  const mediodia = (/** @type {string} */ texto) => new Date(`${texto}T12:00:00Z`);
  const ayer = new Date(mediodia(hoy).getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  if (dia === ayer) return 'Ayer';
  return `${DIAS[mediodia(dia).getUTCDay()]} ${formatearFechaDelPlan(dia, hoy)}`;
}

/**
 * Los registros agrupados por día en Colombia, en el orden en que llegan (lo más reciente
 * primero).
 * @param {RegistroDelHistorial[]} registros
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 * @returns {{ dia: string, titulo: string, registros: RegistroDelHistorial[] }[]}
 */
export function agruparHistorialPorDia(registros, hoy = diaEnColombia()) {
  /** @type {{ dia: string, titulo: string, registros: RegistroDelHistorial[] }[]} */
  const dias = [];
  for (const registro of registros) {
    const dia = diaEnColombia(registro.fecha);
    const ultimo = dias.at(-1);
    if (ultimo?.dia === dia) ultimo.registros.push(registro);
    else dias.push({ dia, titulo: tituloDelDia(dia, hoy), registros: [registro] });
  }
  return dias;
}

/**
 * Las cuentas de Zenda que aparecen en los registros, sin repetir, por nombre (para el filtro).
 * @param {Pick<RegistroDelHistorial, 'cuenta'>[]} registros
 */
export function cuentasDelHistorial(registros) {
  const cuentas = new Map(registros.map(({ cuenta }) => [cuenta.id, cuenta.nombre]));
  return [...cuentas]
    .map(([id, nombre]) => ({ id, nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

// ───────────────────────────── Detalle ─────────────────────────────

/** Nombres de los campos de un plan, en el orden en que se muestran. */
const CAMPOS_DEL_PLAN = Object.freeze({
  nombre: 'Nombre',
  descripcion: 'Para quién es',
  precioMensual: 'Precio mensual',
  precioAnual: 'Precio anual',
  maxUsuarios: 'Usuarios',
  maxCajas: 'Cajas',
  modulos: 'Módulos',
  orden: 'Orden',
  archivado: 'Estado',
});

/**
 * Un campo de un plan como se lee.
 * @param {string} campo
 * @param {unknown} valor
 */
function valorDelPlan(campo, valor) {
  if (campo === 'precioMensual' || campo === 'precioAnual') {
    return formatearPesos(/** @type {string} */ (valor));
  }
  if (campo === 'maxUsuarios') return usuariosDelPlan(/** @type {number | null} */ (valor));
  if (campo === 'maxCajas') return cajasDelPlan(/** @type {number | null} */ (valor ?? null));
  if (campo === 'modulos') {
    const modulos = /** @type {string[]} */ (valor);
    return modulos.length ? listaDeModulos(modulos) : 'Solo lo básico';
  }
  if (campo === 'archivado') return valor ? 'Archivado' : 'Se ofrece';
  if (valor === null || valor === undefined || valor === '') return '—';
  return String(valor);
}

/**
 * Un plan creado: sus precios, su límite y sus módulos.
 * @param {Record<string, unknown>} plan
 * @returns {LineaDelRegistro[]}
 */
function lineasDelPlanCreado(plan) {
  return (
    /** @type {const} */ (['precioMensual', 'precioAnual', 'maxUsuarios', 'maxCajas', 'modulos'])
      // Las cajas son solo de SuperZenda: un plan de restaurante las guarda en null.
      .filter(
        (campo) => campo in plan && !(campo === 'maxCajas' && plan.tipoNegocio !== 'supermercado'),
      )
      .map((campo) => ({ nombre: CAMPOS_DEL_PLAN[campo], valor: valorDelPlan(campo, plan[campo]) }))
  );
}

/**
 * Un plan editado: cada campo que cambió, con lo de antes y lo de ahora. Los módulos dicen
 * cuáles se encendieron y cuáles se apagaron.
 * @param {Record<string, unknown>} antes
 * @param {Record<string, unknown>} despues
 * @returns {LineaDelRegistro[]}
 */
function lineasDelPlanEditado(antes, despues) {
  /** @type {LineaDelRegistro[]} */
  const lineas = [];
  for (const [campo, nombre] of Object.entries(CAMPOS_DEL_PLAN)) {
    if (!(campo in despues)) continue;
    if (campo === 'modulos') {
      const { encendidos, apagados } = cambiosDeModulos(
        /** @type {string[]} */ (antes.modulos ?? []),
        /** @type {string[]} */ (despues.modulos ?? []),
      );
      const partes = [];
      if (encendidos.length) partes.push(`Se enciende ${listaDeModulos(encendidos)}`);
      if (apagados.length) partes.push(`Se apaga ${listaDeModulos(apagados)}`);
      lineas.push({ nombre, valor: partes.join('. ') });
      continue;
    }
    lineas.push({
      nombre,
      antes: valorDelPlan(campo, antes[campo]),
      ahora: valorDelPlan(campo, despues[campo]),
    });
  }
  return lineas;
}

/**
 * El detalle de un registro en líneas para mostrar al abrirlo.
 * @param {Pick<RegistroDelHistorial, 'accion' | 'detalle'>} registro
 * @param {string} [hoy] AAAA-MM-DD en Colombia (para las fechas del plan de un negocio).
 * @returns {LineaDelRegistro[]}
 */
export function lineasDelRegistro({ accion, detalle }, hoy) {
  if (!detalle) return [];
  if (accion === 'crear_plan' && detalle.plan && typeof detalle.plan === 'object') {
    return lineasDelPlanCreado(/** @type {Record<string, unknown>} */ (detalle.plan));
  }
  if (accion === 'editar_plan' && detalle.antes && detalle.despues) {
    return lineasDelPlanEditado(
      /** @type {Record<string, unknown>} */ (detalle.antes),
      /** @type {Record<string, unknown>} */ (detalle.despues),
    );
  }
  if (accion === 'crear_cuenta_zenda' || accion === 'cambiar_cuenta_zenda') {
    /** @type {LineaDelRegistro[]} */
    const lineas = [];
    if (typeof detalle.email === 'string') lineas.push({ nombre: 'Correo', valor: detalle.email });
    // El script del servidor deja su nombre en `origen` (scripts/crear-cuenta-zenda.js).
    if (typeof detalle.origen === 'string') {
      lineas.push({ nombre: 'Desde', valor: 'El servidor (script de cuentas de Zenda)' });
    }
    return lineas;
  }
  // Lo que se hace en un negocio: su plan de antes y el de ahora, la nota del pago, o el plan
  // que prueba y su dueño (ver lineasDelMovimiento). Al crearlo, también su NIT.
  const lineas = /** @type {LineaDelRegistro[]} */ (lineasDelMovimiento(detalle, hoy));
  if (accion === 'crear_negocio' && typeof detalle.nit === 'string') {
    lineas.unshift({ nombre: 'NIT', valor: detalle.nit });
  }
  return lineas;
}
