// @ts-check
// Suscripción del negocio a Zenda: nombres de los planes, el aviso que ve el dueño según el
// estado y el enlace para escribirle a Zenda por WhatsApp.
//
// El estado, las fechas y los días que quedan los calcula el backend (en `suscripcion` de
// GET /auth/yo y GET /negocios/actual). Aquí solo se convierten en textos.
import { diaEnColombia } from './fechas.js';

/**
 * @typedef {object} Suscripcion
 * @property {'prueba' | 'esencial' | 'restaurante' | 'pro'} plan
 * @property {'mensual' | 'anual' | null} cicloPago Null en la prueba.
 * @property {string} venceEl Último día pagado, AAAA-MM-DD.
 * @property {string} graciaHasta Último día en que funciona sin pagar, AAAA-MM-DD.
 * @property {number} diasRestantes 0 si vence hoy; negativo si ya venció.
 * @property {boolean} suspendidaAMano
 * @property {'prueba' | 'al_dia' | 'por_vencer' | 'vencida' | 'suspendida'} estado
 */

/** WhatsApp de Zenda: para elegir un plan, renovarlo o reactivar una cuenta. */
export const WHATSAPP_ZENDA = Object.freeze({ numero: '573137977250', visible: '313 797 7250' });

/** Nombre de cada plan. */
export const NOMBRES_PLAN = Object.freeze({
  prueba: 'Prueba gratis',
  esencial: 'Esencial',
  restaurante: 'Restaurante',
  pro: 'Pro',
});

/** Cómo se dice cada ciclo de pago. */
export const NOMBRES_CICLO = Object.freeze({ mensual: 'Mensual', anual: 'Anual' });

/**
 * Apariencia de cada estado (para ChipEstado).
 * @type {Readonly<Record<Suscripcion['estado'], import('./estados.js').Apariencia>>}
 */
export const ESTADOS_SUSCRIPCION = Object.freeze({
  prueba: { etiqueta: 'En prueba', color: 'info', icono: 'i-lucide-sparkles' },
  al_dia: { etiqueta: 'Al día', color: 'success', icono: 'i-lucide-circle-check' },
  por_vencer: { etiqueta: 'Por vencer', color: 'warning', icono: 'i-lucide-clock-alert' },
  vencida: { etiqueta: 'Vencida', color: 'error', icono: 'i-lucide-circle-alert' },
  suspendida: { etiqueta: 'Suspendida', color: 'error', icono: 'i-lucide-ban' },
});

const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

/**
 * Una fecha del plan como se dice: "19 de diciembre", con el año si no es el de hoy
 * ("19 de enero de 2027"). Se arma a mano: la fecha no tiene hora y no debe moverse de día
 * por la zona horaria del dispositivo.
 * @param {string} fecha AAAA-MM-DD
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 */
export function formatearFechaDelPlan(fecha, hoy = diaEnColombia()) {
  const [anio, mes, dia] = fecha.split('-');
  const conAnio = anio === hoy.slice(0, 4) ? '' : ` de ${anio}`;
  return `${Number(dia)} de ${MESES[Number(mes) - 1]}${conAnio}`;
}

/** @param {number} dias */
function cuandoVence(dias) {
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  return `en ${dias} días`;
}

/**
 * @typedef {object} AvisoDeSuscripcion
 * @property {'info' | 'warning' | 'error'} color
 * @property {string} icono
 * @property {string} titulo
 * @property {string} descripcion
 * @property {boolean} cerrable Se puede ocultar por hoy (los que no urgen).
 */

/**
 * El aviso que ve el dueño arriba de la app según su suscripción, o null si está al día.
 * - Prueba: cuántos días le quedan.
 * - Por vencer: cuándo vence.
 * - Vencida: hasta cuándo puede pagar antes de que se suspenda.
 * - Suspendida: solo la ve el administrador de Zenda (los demás no pueden entrar).
 * @param {Suscripcion} suscripcion
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 * @returns {AvisoDeSuscripcion | null}
 */
export function avisoDeSuscripcion(suscripcion, hoy = diaEnColombia()) {
  const { estado, plan, diasRestantes } = suscripcion;
  const vence = formatearFechaDelPlan(suscripcion.venceEl, hoy);

  if (estado === 'prueba') {
    const quedan = diasRestantes === 1 ? 'te queda 1 día' : `te quedan ${diasRestantes} días`;
    return {
      color: 'info',
      icono: ESTADOS_SUSCRIPCION.prueba.icono,
      titulo:
        diasRestantes === 0
          ? 'Hoy es el último día de tu prueba gratis'
          : `Prueba gratis: ${quedan}`,
      descripcion: `Va hasta el ${vence}. Escríbenos para elegir tu plan y seguir sin interrupciones.`,
      cerrable: true,
    };
  }
  if (estado === 'por_vencer') {
    return {
      color: 'warning',
      icono: ESTADOS_SUSCRIPCION.por_vencer.icono,
      titulo: `Tu plan ${NOMBRES_PLAN[plan]} vence ${cuandoVence(diasRestantes)}`,
      descripcion: `Está pagado hasta el ${vence}. Renuévalo para seguir sin interrupciones.`,
      cerrable: true,
    };
  }
  if (estado === 'vencida') {
    return {
      color: 'error',
      icono: ESTADOS_SUSCRIPCION.vencida.icono,
      titulo:
        plan === 'prueba' ? `Tu prueba gratis terminó el ${vence}` : `Tu plan venció el ${vence}`,
      descripcion: `Tienes hasta el ${formatearFechaDelPlan(suscripcion.graciaHasta, hoy)} para pagar. Después, nadie del negocio podrá ingresar a Zenda.`,
      cerrable: false,
    };
  }
  if (estado === 'suspendida') {
    return {
      color: 'error',
      icono: ESTADOS_SUSCRIPCION.suspendida.icono,
      titulo: 'La cuenta de este negocio está suspendida',
      descripcion:
        'Nadie del negocio puede ingresar, solo el administrador de Zenda. Registra el pago en Configuración para reactivarla.',
      cerrable: false,
    };
  }
  return null;
}

/**
 * Enlace para escribirle a Zenda por WhatsApp con el mensaje listo.
 * @param {{ nombre?: string, nit?: string }} negocio
 * @param {'elegir' | 'renovar' | 'reactivar'} motivo
 */
export function enlaceWhatsAppZenda(negocio, motivo) {
  const deQuien = negocio.nombre
    ? `de ${negocio.nombre}${negocio.nit ? ` (NIT ${negocio.nit})` : ''}`
    : `del negocio con NIT ${negocio.nit ?? ''}`;
  const mensajes = {
    elegir: `Hola, soy ${deQuien} y quiero elegir mi plan de Zenda.`,
    renovar: `Hola, soy ${deQuien} y quiero renovar mi plan de Zenda.`,
    reactivar: `Hola, soy ${deQuien} y quiero reactivar la cuenta en Zenda.`,
  };
  return `https://wa.me/${WHATSAPP_ZENDA.numero}?text=${encodeURIComponent(mensajes[motivo])}`;
}

/**
 * Indica si un dato de la auditoría es una suscripción guardada (registrar_pago_suscripcion y
 * cambiar_suscripcion guardan la de antes y la de ahora).
 * @param {unknown} valor
 * @returns {valor is { plan: Suscripcion['plan'], cicloPago: Suscripcion['cicloPago'], venceEl: string, suspendida?: boolean }}
 */
export function esSuscripcionGuardada(valor) {
  return typeof valor === 'object' && valor !== null && 'plan' in valor && 'venceEl' in valor;
}

/**
 * Una suscripción en una línea, para la auditoría: "Restaurante mensual, hasta el 19 de enero
 * de 2027" o "Prueba gratis, hasta el 19 de diciembre, suspendida".
 * @param {{ plan: Suscripcion['plan'], cicloPago: Suscripcion['cicloPago'], venceEl: string, suspendida?: boolean }} datos
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 */
export function resumenDeSuscripcion(datos, hoy = diaEnColombia()) {
  const ciclo = datos.cicloPago ? ` ${NOMBRES_CICLO[datos.cicloPago].toLowerCase()}` : '';
  const suspendida = datos.suspendida ? ', suspendida' : '';
  return `${NOMBRES_PLAN[datos.plan]}${ciclo}, hasta el ${formatearFechaDelPlan(datos.venceEl, hoy)}${suspendida}`;
}
