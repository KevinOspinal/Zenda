// @ts-check
// Planes en la consola de Zenda: el formulario para crear o editar un plan (la clave que se
// sugiere con el nombre, qué cambió) y qué les llega a los negocios que lo tienen.
// Son funciones puras, para probarlas fácil (tests/unit/planesConsola.test.js). Las reglas
// copian las del backend (src/modules/consola/planes.*).

import { aDecimal, esMontoValido, formatearPesos, montoComoTexto } from './dinero.js';
import { cambiosDeModulos, listaDeModulos, ordenarModulos } from './modulos.js';

/** @typedef {import('~/stores/planesConsola.js').PlanDeLaConsola} PlanDeLaConsola */

/**
 * Lo que se escribe en el formulario de un plan. Los precios, como los entrega CampoDinero
 * ("120000"); el límite, como lo entrega el campo numérico (texto o número).
 * @typedef {object} DatosDelPlan
 * @property {string} nombre
 * @property {string} clave
 * @property {string} descripcion
 * @property {string} precioMensual
 * @property {string} precioAnual
 * @property {boolean} ilimitados
 * @property {string | number} maxUsuarios
 * @property {boolean} cajasIlimitadas Solo SuperZenda.
 * @property {string | number} maxCajas Solo SuperZenda: cuántas cajas activas puede tener.
 * @property {string[]} modulos
 * @property {import('./nichos.js').TipoNegocio} tipoNegocio Se elige al crearlo; no cambia.
 */

/**
 * Lo que se envía al editar un plan: solo lo que cambió.
 * @typedef {{ nombre?: string, descripcion?: string | null, precioMensual?: string,
 *   precioAnual?: string, maxUsuarios?: number | null, maxCajas?: number | null,
 *   modulos?: string[] }} CambiosDelPlan
 */

/** Por costumbre, el precio anual vale 10 meses (se sugiere; no se obliga). */
export const MESES_DEL_PRECIO_ANUAL = 10;

/** Lo que de un plan ven los negocios que lo tienen: si cambia, les llega al instante. */
const LO_QUE_VEN_LOS_NEGOCIOS = /** @type {const} */ ([
  'nombre',
  'precioMensual',
  'precioAnual',
  'maxUsuarios',
  'maxCajas',
  'modulos',
]);

/**
 * Clave que se sugiere con el nombre de un plan nuevo: minúsculas sin tildes, con _ en vez
 * de espacios y empezando por una letra (como la pide el backend). "Plan Café 2" → "plan_cafe_2".
 * @param {string} nombre
 */
export function claveDesdeNombre(nombre) {
  const base = nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!base) return '';
  const conLetra = /^[a-z]/.test(base) ? base : `plan_${base}`;
  return conLetra.slice(0, 40).replace(/_+$/, '');
}

/**
 * Lo que dice cada plan de sus usuarios: "Hasta 10 usuarios" o "Usuarios ilimitados".
 * @param {number | null} maxUsuarios
 */
export function usuariosDelPlan(maxUsuarios) {
  return maxUsuarios === null ? 'Usuarios ilimitados' : `Hasta ${maxUsuarios} usuarios`;
}

/**
 * Lo que dice un plan de SuperZenda de sus cajas: "Hasta 4 cajas", "1 caja" o "Cajas
 * ilimitadas".
 * @param {number | null} maxCajas
 */
export function cajasDelPlan(maxCajas) {
  if (maxCajas === null) return 'Cajas ilimitadas';
  return maxCajas === 1 ? '1 caja' : `Hasta ${maxCajas} cajas`;
}

/**
 * El precio anual que se sugiere para un precio mensual (10 meses), o '' si no es un monto.
 * @param {string} precioMensual
 */
export function precioAnualSugerido(precioMensual) {
  if (!esMontoValido(precioMensual)) return '';
  return montoComoTexto(aDecimal(precioMensual).times(MESES_DEL_PRECIO_ANUAL));
}

/**
 * Los planes de un tipo de negocio. Uno sin tipo (un API de antes de SuperZenda) es de
 * restaurante.
 * @template {{ tipoNegocio?: string }} P
 * @param {P[]} planes
 * @param {string} tipo
 * @returns {P[]}
 */
export function planesDelNicho(planes, tipo) {
  return planes.filter((plan) => (plan.tipoNegocio ?? 'restaurante') === tipo);
}

/**
 * El formulario lleno con un plan, o vacío para crear uno de un tipo de negocio.
 * @param {PlanDeLaConsola | null} plan
 * @param {import('./nichos.js').TipoNegocio} [tipoNegocio] El del plan nuevo.
 * @returns {DatosDelPlan}
 */
export function datosDelFormularioDePlan(plan, tipoNegocio = 'restaurante') {
  if (!plan) {
    return {
      nombre: '',
      clave: '',
      descripcion: '',
      precioMensual: '',
      precioAnual: '',
      ilimitados: false,
      maxUsuarios: '',
      cajasIlimitadas: false,
      maxCajas: '',
      modulos: [],
      tipoNegocio,
    };
  }
  return {
    nombre: plan.nombre,
    clave: plan.clave,
    descripcion: plan.descripcion ?? '',
    precioMensual: montoComoTexto(plan.precioMensual),
    precioAnual: montoComoTexto(plan.precioAnual),
    ilimitados: plan.maxUsuarios === null,
    maxUsuarios: plan.maxUsuarios ?? '',
    cajasIlimitadas: plan.maxCajas === null && plan.tipoNegocio === 'supermercado',
    maxCajas: plan.maxCajas ?? '',
    modulos: [...plan.modulos],
    tipoNegocio: plan.tipoNegocio ?? 'restaurante',
  };
}

/**
 * El límite de usuarios del formulario como lo pide el API: null si son ilimitados.
 * @param {Pick<DatosDelPlan, 'ilimitados' | 'maxUsuarios'>} datos
 */
function limiteDelFormulario({ ilimitados, maxUsuarios }) {
  return ilimitados ? null : Number(String(maxUsuarios).trim());
}

/**
 * El límite de cajas del formulario como lo pide el API: null si son ilimitadas.
 * @param {Pick<DatosDelPlan, 'cajasIlimitadas' | 'maxCajas'>} datos
 */
function limiteDeCajasDelFormulario({ cajasIlimitadas, maxCajas }) {
  return cajasIlimitadas ? null : Number(String(maxCajas).trim());
}

/**
 * El cuerpo para crear un plan (POST /plataforma/planes). Sin descripción, no se envía.
 * @param {DatosDelPlan} datos
 */
export function planNuevo(datos) {
  const descripcion = datos.descripcion.trim();
  return {
    clave: datos.clave.trim(),
    nombre: datos.nombre.trim(),
    ...(descripcion ? { descripcion } : {}),
    precioMensual: datos.precioMensual,
    precioAnual: datos.precioAnual,
    maxUsuarios: limiteDelFormulario(datos),
    // Solo un plan de SuperZenda tiene límite de cajas (el API lo exige).
    ...(datos.tipoNegocio === 'supermercado'
      ? { maxCajas: limiteDeCajasDelFormulario(datos) }
      : {}),
    modulos: ordenarModulos(datos.modulos),
    tipoNegocio: datos.tipoNegocio,
  };
}

/**
 * Lo que cambió del plan en el formulario (PATCH /plataforma/planes/:clave). Los precios se
 * comparan como dinero ("120000" es igual a "120000.00") y los módulos sin importar el orden.
 * @param {PlanDeLaConsola} plan
 * @param {DatosDelPlan} datos
 * @returns {CambiosDelPlan}
 */
export function cambiosDelPlan(plan, datos) {
  /** @type {CambiosDelPlan} */
  const cambios = {};

  const nombre = datos.nombre.trim();
  if (nombre !== plan.nombre) cambios.nombre = nombre;

  const descripcion = datos.descripcion.trim() || null;
  if (descripcion !== (plan.descripcion ?? null)) cambios.descripcion = descripcion;

  if (esOtroPrecio(datos.precioMensual, plan.precioMensual)) {
    cambios.precioMensual = datos.precioMensual;
  }
  if (esOtroPrecio(datos.precioAnual, plan.precioAnual)) {
    cambios.precioAnual = datos.precioAnual;
  }

  const maxUsuarios = limiteDelFormulario(datos);
  if (maxUsuarios !== plan.maxUsuarios) cambios.maxUsuarios = maxUsuarios;

  if (plan.tipoNegocio === 'supermercado') {
    const maxCajas = limiteDeCajasDelFormulario(datos);
    if (maxCajas !== (plan.maxCajas ?? null)) cambios.maxCajas = maxCajas;
  }

  const modulos = ordenarModulos(datos.modulos);
  if (modulos.join() !== ordenarModulos(plan.modulos).join()) cambios.modulos = modulos;

  return cambios;
}

/**
 * Indica si un precio escrito es distinto al guardado. Mientras no sea un monto (se está
 * escribiendo), cuenta como distinto: el formulario no deja guardarlo así.
 * @param {string} escrito
 * @param {string} guardado
 */
function esOtroPrecio(escrito, guardado) {
  return !esMontoValido(escrito) || !aDecimal(escrito).equals(guardado);
}

/**
 * Indica si los cambios les llegan a los negocios que tienen el plan (la descripción no: solo
 * la ve Zenda).
 * @param {CambiosDelPlan} cambios
 */
export function cambiaParaLosNegocios(cambios) {
  return LO_QUE_VEN_LOS_NEGOCIOS.some((campo) => campo in cambios);
}

/**
 * Lo que les llega a los negocios, en frases para confirmar antes de guardar:
 * "Precio mensual: $ 120.000 → $ 130.000", "Se enciende Inventario".
 * @param {PlanDeLaConsola} plan
 * @param {CambiosDelPlan} cambios
 */
export function resumenDeCambiosDelPlan(plan, cambios) {
  const frases = [];
  if (cambios.nombre !== undefined) frases.push(`Nombre: ${plan.nombre} → ${cambios.nombre}`);
  if (cambios.precioMensual !== undefined) {
    frases.push(
      `Precio mensual: ${formatearPesos(plan.precioMensual)} → ${formatearPesos(cambios.precioMensual)}`,
    );
  }
  if (cambios.precioAnual !== undefined) {
    frases.push(
      `Precio anual: ${formatearPesos(plan.precioAnual)} → ${formatearPesos(cambios.precioAnual)}`,
    );
  }
  if (cambios.maxUsuarios !== undefined) {
    frases.push(
      `${usuariosDelPlan(plan.maxUsuarios)} → ${usuariosDelPlan(cambios.maxUsuarios).toLowerCase()}`,
    );
  }
  if (cambios.maxCajas !== undefined) {
    frases.push(
      `${cajasDelPlan(plan.maxCajas ?? null)} → ${cajasDelPlan(cambios.maxCajas).toLowerCase()}`,
    );
  }
  if (cambios.modulos) {
    const { encendidos, apagados } = cambiosDeModulos(plan.modulos, cambios.modulos);
    if (encendidos.length) frases.push(`Se enciende ${listaDeModulos(encendidos)}`);
    if (apagados.length) frases.push(`Se apaga ${listaDeModulos(apagados)}`);
  }
  return frases;
}

/**
 * Cómo se dice a cuántos negocios les llega: "1 negocio", "12 negocios".
 * @param {number} cantidad
 */
export function cuantosNegocios(cantidad) {
  return `${cantidad} ${cantidad === 1 ? 'negocio' : 'negocios'}`;
}
