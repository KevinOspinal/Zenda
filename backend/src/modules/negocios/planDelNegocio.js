// @ts-check
// El plan de cada negocio: qué módulos tiene activos, cuántos usuarios y cuántas cajas (SuperZenda)
// puede tener y cuánto paga, según el plan del catálogo (tabla planes) y los ajustes de ese negocio (su plan
// personalizado).
//
// Los ajustes se guardan como diferencia con el plan: módulos agregados y quitados, límites de
// usuarios y de cajas y precio propios. Así, si Zenda le agrega un módulo al plan Restaurante, les llega a
// todos los negocios que lo tienen sin tocar lo que se acordó con cada uno.
import { CLAVES_MODULOS } from '../../config/modulos.js';

/** @typedef {import('@prisma/client').Prisma.Decimal} Decimal */

/** Campos del plan del catálogo que se necesitan para el plan de un negocio. */
export const CAMPOS_PLAN = /** @type {const} */ ({
  clave: true,
  nombre: true,
  precioMensual: true,
  precioAnual: true,
  maxUsuarios: true,
  maxCajas: true,
  modulos: true,
  tipoNegocio: true,
});

/**
 * Un plan del catálogo, como lo trae CAMPOS_PLAN.
 * @typedef {object} PlanDelCatalogo
 * @property {string} clave
 * @property {string} nombre
 * @property {Decimal} precioMensual
 * @property {Decimal} precioAnual
 * @property {number | null} maxUsuarios Null = usuarios ilimitados.
 * @property {number | null} maxCajas Cajas de un supermercado; null = ilimitadas (o un plan de
 *   restaurante, que no tiene varias cajas).
 * @property {string[]} modulos
 * @property {import('../../config/nichos.js').TipoNegocio} tipoNegocio Para qué tipo de negocio es.
 */

/**
 * Lo que el negocio tiene distinto a su plan.
 * @typedef {object} AjustesDelPlan
 * @property {string[]} modulosAgregados Módulos que el plan no trae y este negocio sí.
 * @property {string[]} modulosQuitados Módulos que el plan trae y este negocio no.
 * @property {number | null} maxUsuarios Límite propio; null = el del plan.
 * @property {number | null} maxCajas Límite propio de cajas; null = el del plan.
 * @property {Decimal | null} precioAcordado Precio propio por su ciclo; null = el del plan.
 */

/**
 * Deja solo los módulos que existen, sin repetir y en el orden del catálogo de módulos. Una
 * clave que ya no existe en el código (un módulo que se retiró) se ignora.
 * @param {Iterable<string>} modulos
 * @returns {string[]}
 */
export function ordenarModulos(modulos) {
  const incluidos = new Set(modulos);
  return CLAVES_MODULOS.filter((clave) => incluidos.has(clave));
}

/**
 * Módulos activos del negocio: los de su plan, más los agregados, menos los quitados.
 * @param {string[]} modulosDelPlan
 * @param {Pick<AjustesDelPlan, 'modulosAgregados' | 'modulosQuitados'>} ajustes
 * @returns {string[]}
 */
export function modulosActivos(modulosDelPlan, { modulosAgregados, modulosQuitados }) {
  const quitados = new Set(modulosQuitados);
  return ordenarModulos([...modulosDelPlan, ...modulosAgregados]).filter(
    (modulo) => !quitados.has(modulo),
  );
}

/**
 * Ajustes de módulos para que el negocio quede exactamente con `deseados` sobre un plan: se
 * agrega lo que el plan no trae y se quita lo que trae y no se quiere. Es lo que se guarda
 * cuando Zenda enciende o apaga módulos con los interruptores.
 * @param {string[]} modulosDelPlan
 * @param {string[]} deseados
 * @returns {{ modulosAgregados: string[], modulosQuitados: string[] }}
 */
export function ajustesParaTener(modulosDelPlan, deseados) {
  const delPlan = new Set(modulosDelPlan);
  const quiere = new Set(deseados);
  return {
    modulosAgregados: ordenarModulos(deseados.filter((modulo) => !delPlan.has(modulo))),
    modulosQuitados: ordenarModulos(modulosDelPlan.filter((modulo) => !quiere.has(modulo))),
  };
}

/**
 * Ajustes de módulos limpios frente a un plan: no se agrega lo que el plan ya trae ni se quita
 * lo que no trae. Se usa al cambiar de plan; por ejemplo, un negocio en Esencial con
 * domicilios agregados que pasa a Restaurante (que ya los trae) queda sin ajustes.
 * @param {string[]} modulosDelPlan
 * @param {Pick<AjustesDelPlan, 'modulosAgregados' | 'modulosQuitados'>} ajustes
 * @returns {{ modulosAgregados: string[], modulosQuitados: string[] }}
 */
export function limpiarAjustes(modulosDelPlan, { modulosAgregados, modulosQuitados }) {
  const delPlan = new Set(modulosDelPlan);
  return {
    modulosAgregados: ordenarModulos(modulosAgregados.filter((modulo) => !delPlan.has(modulo))),
    modulosQuitados: ordenarModulos(modulosQuitados.filter((modulo) => delPlan.has(modulo))),
  };
}

/**
 * Cuántos usuarios puede tener el negocio: su límite propio o el del plan. Null = ilimitados.
 * @param {Pick<PlanDelCatalogo, 'maxUsuarios'>} plan
 * @param {Pick<AjustesDelPlan, 'maxUsuarios'>} ajustes
 * @returns {number | null}
 */
export function limiteDeUsuarios(plan, ajustes) {
  return ajustes.maxUsuarios ?? plan.maxUsuarios;
}

/**
 * Cuántas cajas activas puede tener el negocio (SuperZenda): su límite propio o el del plan.
 * Null = ilimitadas.
 * @param {Pick<PlanDelCatalogo, 'maxCajas'>} plan
 * @param {Pick<AjustesDelPlan, 'maxCajas'>} ajustes
 * @returns {number | null}
 */
export function limiteDeCajas(plan, ajustes) {
  return ajustes.maxCajas ?? plan.maxCajas;
}

/**
 * Lo que paga el negocio por su ciclo: el precio acordado o el del plan (el anual si paga por
 * año; el mensual si paga por mes o si está en prueba).
 * @param {Pick<PlanDelCatalogo, 'precioMensual' | 'precioAnual'>} plan
 * @param {Pick<AjustesDelPlan, 'precioAcordado'>} ajustes
 * @param {'mensual' | 'anual' | null} cicloPago
 * @returns {Decimal}
 */
export function precioDelNegocio(plan, ajustes, cicloPago) {
  if (ajustes.precioAcordado !== null) return ajustes.precioAcordado;
  return cicloPago === 'anual' ? plan.precioAnual : plan.precioMensual;
}

/**
 * Cambios que Zenda pide en los ajustes de un negocio. Lo que no se manda no cambia.
 * @typedef {object} CambiosDeAjustes
 * @property {string[]} [modulos] Los módulos que debe tener activos (los interruptores).
 * @property {number | null} [maxUsuarios] Límite propio; null = el del plan.
 * @property {number | null} [maxCajas] Límite propio de cajas; null = el del plan.
 * @property {string | null} [precioAcordado] Precio propio por su ciclo; null = el del plan.
 */

/**
 * Ajustes con los que queda el negocio después de cambiar de plan, de ciclo o los ajustes
 * mismos:
 * - Módulos: si se mandan los que debe tener, quedan exactamente esos. Si no, se conservan los
 *   ajustes de antes, limpios frente al plan con el que queda.
 * - Límites de usuarios y de cajas y precio acordado: si se mandan, quedan esos. Si no, se
 *   conservan, salvo que cambie el plan (vuelven a los del plan) o el ciclo (el precio, porque es
 *   el de un mes o el de un año). Son lo que se negoció para ese plan y ese ciclo.
 * Un límite igual al del plan no es un ajuste: se guarda como null.
 * @param {object} cambio
 * @param {AjustesDelPlan} cambio.anteriores
 * @param {PlanDelCatalogo} cambio.plan El plan con el que queda el negocio.
 * @param {boolean} cambio.cambiaDePlan
 * @param {boolean} cambio.cambiaDeCiclo
 * @param {CambiosDeAjustes} [cambio.cambios]
 * @returns {{ modulosAgregados: string[], modulosQuitados: string[], maxUsuarios: number | null,
 *   maxCajas: number | null, precioAcordado: Decimal | string | null }}
 */
export function ajustesQueQuedan({ anteriores, plan, cambiaDePlan, cambiaDeCiclo, cambios = {} }) {
  // 1. Módulos.
  const modulos =
    cambios.modulos === undefined
      ? limpiarAjustes(plan.modulos, anteriores)
      : ajustesParaTener(plan.modulos, cambios.modulos);

  // 2. Límite de usuarios.
  let maxUsuarios = cambiaDePlan ? null : anteriores.maxUsuarios;
  if (cambios.maxUsuarios !== undefined) maxUsuarios = cambios.maxUsuarios;
  if (maxUsuarios === plan.maxUsuarios) maxUsuarios = null;

  // 3. Límite de cajas (SuperZenda), con la misma regla.
  let maxCajas = cambiaDePlan ? null : anteriores.maxCajas;
  if (cambios.maxCajas !== undefined) maxCajas = cambios.maxCajas;
  if (maxCajas === plan.maxCajas) maxCajas = null;

  // 4. Precio acordado.
  /** @type {Decimal | string | null} */
  let precioAcordado = cambiaDePlan || cambiaDeCiclo ? null : anteriores.precioAcordado;
  if (cambios.precioAcordado !== undefined) precioAcordado = cambios.precioAcordado;

  return { ...modulos, maxUsuarios, maxCajas, precioAcordado };
}
