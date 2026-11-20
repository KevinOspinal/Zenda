// @ts-check
// Suscripción del negocio a Zenda: en qué estado está según el último día pagado, y hasta
// cuándo queda pagado al registrar un pago.
//
// Estados (se calculan con la fecha de hoy en Colombia; no se guardan):
// - prueba: el primer mes gratis. Todo funciona.
// - al_dia: pagó y le quedan más de DIAS_DE_AVISO días. Todo funciona.
// - por_vencer: le quedan DIAS_DE_AVISO días o menos. Todo funciona; el dueño ve un aviso.
// - vencida: pasó la fecha, pero está dentro de los DIAS_DE_GRACIA. Todo funciona, con un
//   aviso en rojo: así un pago que llega un día tarde no apaga el sistema en pleno servicio.
// - suspendida: pasaron los días de gracia, o Zenda la suspendió a mano. Nadie del negocio
//   puede ingresar, salvo el administrador de Zenda (para registrar el pago). No se borra nada.
import { diasEntre, hoyEnColombia, sumarDias, sumarMeses, textoDeFecha } from '../../lib/fechas.js';

/** Desde cuántos días antes del vencimiento se avisa al dueño. */
export const DIAS_DE_AVISO = 7;

/** Días después del vencimiento en los que el negocio todavía puede trabajar. */
export const DIAS_DE_GRACIA = 3;

/** Meses que paga cada ciclo. */
export const MESES_POR_CICLO = Object.freeze({ mensual: 1, anual: 12 });

/** @typedef {'prueba' | 'esencial' | 'restaurante' | 'pro'} Plan */
/** @typedef {'mensual' | 'anual'} CicloPago */
/** @typedef {'prueba' | 'al_dia' | 'por_vencer' | 'vencida' | 'suspendida'} EstadoSuscripcion */

/**
 * La suscripción como está guardada en la tabla tenants.
 * @typedef {object} DatosSuscripcion
 * @property {Plan} plan
 * @property {CicloPago | null} cicloPago Null mientras está en prueba.
 * @property {Date} venceEl Último día pagado (columna DATE).
 * @property {boolean} suspendida Zenda la suspendió a mano.
 */

/** Campos de la suscripción para pedirlos con `select` de Prisma. */
export const CAMPOS_SUSCRIPCION = /** @type {const} */ ({
  plan: true,
  cicloPago: true,
  venceEl: true,
  suspendida: true,
});

/**
 * Estado de la suscripción en una fecha.
 * @param {DatosSuscripcion} datos
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 * @returns {EstadoSuscripcion}
 */
export function estadoDeSuscripcion({ plan, venceEl, suspendida }, hoy = hoyEnColombia()) {
  const diasRestantes = diasEntre(hoy, textoDeFecha(venceEl));
  if (suspendida || diasRestantes < -DIAS_DE_GRACIA) return 'suspendida';
  if (diasRestantes < 0) return 'vencida';
  if (plan === 'prueba') return 'prueba';
  if (diasRestantes <= DIAS_DE_AVISO) return 'por_vencer';
  return 'al_dia';
}

/**
 * Indica si nadie del negocio (salvo el administrador de Zenda) puede ingresar.
 * @param {DatosSuscripcion} datos
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 */
export function estaSuspendida(datos, hoy = hoyEnColombia()) {
  return estadoDeSuscripcion(datos, hoy) === 'suspendida';
}

/**
 * La suscripción lista para la app: el plan, las fechas y el estado. La app muestra los avisos
 * con estos datos; no calcula nada.
 * @param {DatosSuscripcion} datos
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 */
export function presentarSuscripcion(datos, hoy = hoyEnColombia()) {
  const venceEl = textoDeFecha(datos.venceEl);
  return {
    plan: datos.plan,
    cicloPago: datos.cicloPago,
    venceEl,
    // Último día en que funciona si no paga: desde el día siguiente queda suspendida.
    graciaHasta: sumarDias(venceEl, DIAS_DE_GRACIA),
    // 0 si vence hoy; negativo si ya venció.
    diasRestantes: diasEntre(hoy, venceEl),
    suspendidaAMano: datos.suspendida,
    estado: estadoDeSuscripcion(datos, hoy),
  };
}

/**
 * Último día pagado después de registrar un pago.
 * - Si la cuenta funciona (prueba, al día, por vencer o vencida en los días de gracia), el
 *   tiempo pagado se suma al vencimiento: el negocio no pierde días de la prueba ni de lo que ya
 *   pagó, y su fecha de pago se conserva (si vencía el 19, sigue venciendo el 19).
 * - Si estaba suspendida por la fecha, se cuenta desde hoy: no se cobran los días en que no
 *   pudo trabajar.
 * Una suspensión a mano no cambia la cuenta: se suma al vencimiento si aún no ha pasado.
 * @param {DatosSuscripcion} datos
 * @param {CicloPago} ciclo
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 * @returns {string} AAAA-MM-DD
 */
export function vencimientoDespuesDelPago(datos, ciclo, hoy = hoyEnColombia()) {
  const venceEl = textoDeFecha(datos.venceEl);
  const suspendidaPorFecha = diasEntre(hoy, venceEl) < -DIAS_DE_GRACIA;
  const desde = suspendidaPorFecha ? hoy : venceEl;
  return sumarMeses(desde, MESES_POR_CICLO[ciclo]);
}
