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

/** Días de la prueba gratis (el backend la da por 1 mes): para la barra de lo que queda. */
const DIAS_DE_PRUEBA = 30;

/** @param {number} dias */
function cuandoVence(dias) {
  if (dias === 0) return 'hoy';
  if (dias === 1) return 'mañana';
  return `en ${dias} días`;
}

/**
 * Los días que quedan, como van en la ficha grande del aviso: "12 días", "1 día" u "Hoy".
 * @param {number} dias
 * @param {string} siEsHoy Lo que va debajo de "Hoy" (por ejemplo, "último día").
 * @returns {ContadorDelAviso}
 */
function contadorDeDias(dias, siEsHoy) {
  if (dias <= 0) return { valor: 'Hoy', unidad: siEsHoy };
  return { valor: String(dias), unidad: dias === 1 ? 'día' : 'días' };
}

/**
 * @typedef {object} ContadorDelAviso
 * @property {string} valor El número grande ("12") u "Hoy".
 * @property {string} unidad Lo que va debajo ("días").
 */

/**
 * @typedef {object} AvisoDeSuscripcion
 * @property {'primary' | 'warning' | 'error'} color Marca en la prueba; amarillo o rojo si urge.
 * @property {string} icono
 * @property {string} etiqueta Antetítulo corto: "Prueba gratis", "Plan Restaurante"...
 * @property {string} titulo
 * @property {string} descripcion
 * @property {ContadorDelAviso | null} contador Días que quedan, en grande; null si no aplica.
 * @property {number | null} restante Parte de la prueba que queda, de 0 a 1 (para la barra).
 * @property {boolean} cerrable Se puede ocultar por hoy (los que no urgen).
 */

/**
 * El aviso que ve el dueño arriba de la app según su suscripción, o null si está al día.
 * - Prueba: cuántos días le quedan, con los colores de la marca.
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
    const quedan =
      diasRestantes === 1
        ? 'Te queda 1 día de prueba'
        : `Te quedan ${diasRestantes} días de prueba`;
    return {
      color: 'primary',
      icono: ESTADOS_SUSCRIPCION.prueba.icono,
      etiqueta: 'Prueba gratis',
      titulo: diasRestantes === 0 ? 'Hoy es el último día de tu prueba' : quedan,
      descripcion: `Va hasta el ${vence}. Escríbenos para elegir tu plan y seguir sin interrupciones.`,
      contador: contadorDeDias(diasRestantes, 'último día'),
      restante: Math.min(1, Math.max(0, diasRestantes / DIAS_DE_PRUEBA)),
      cerrable: true,
    };
  }
  if (estado === 'por_vencer') {
    return {
      color: 'warning',
      icono: ESTADOS_SUSCRIPCION.por_vencer.icono,
      etiqueta: `Plan ${NOMBRES_PLAN[plan]}`,
      titulo: `Tu plan vence ${cuandoVence(diasRestantes)}`,
      descripcion: `Está pagado hasta el ${vence}. Renuévalo para seguir sin interrupciones.`,
      contador: contadorDeDias(diasRestantes, 'vence'),
      restante: null,
      cerrable: true,
    };
  }
  if (estado === 'vencida') {
    return {
      color: 'error',
      icono: ESTADOS_SUSCRIPCION.vencida.icono,
      etiqueta: plan === 'prueba' ? 'Prueba terminada' : 'Plan vencido',
      titulo:
        plan === 'prueba' ? `Tu prueba gratis terminó el ${vence}` : `Tu plan venció el ${vence}`,
      descripcion: `Tienes hasta el ${formatearFechaDelPlan(suscripcion.graciaHasta, hoy)} para pagar. Después, nadie del negocio podrá ingresar a Zenda.`,
      contador: null,
      restante: null,
      cerrable: false,
    };
  }
  if (estado === 'suspendida') {
    return {
      color: 'error',
      icono: ESTADOS_SUSCRIPCION.suspendida.icono,
      etiqueta: 'Cuenta suspendida',
      titulo: 'La cuenta de este negocio está suspendida',
      descripcion: suscripcion.suspendidaAMano
        ? 'Nadie del negocio puede ingresar, solo el administrador de Zenda. Quita la suspensión en Configuración cuando corresponda.'
        : 'Nadie del negocio puede ingresar, solo el administrador de Zenda. Registra el pago en Configuración para reactivarla.',
      contador: null,
      restante: null,
      cerrable: false,
    };
  }
  return null;
}

/**
 * Hasta cuándo va el plan, en una línea, para "Tu plan de Zenda" en la configuración (ahí no
 * sale el aviso de arriba, así que también dice los días que quedan o hasta cuándo pagar):
 * "Prueba gratis hasta el 19 de diciembre · quedan 29 días",
 * "Pagado hasta el 23 de noviembre · vence en 3 días" o
 * "Venció el 19 de noviembre · puedes pagar hasta el 22 de noviembre".
 * @param {Suscripcion} suscripcion
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 */
export function vigenciaDelPlan(suscripcion, hoy = diaEnColombia()) {
  const { estado, plan, diasRestantes } = suscripcion;
  const fecha = formatearFechaDelPlan(suscripcion.venceEl, hoy);

  if (diasRestantes < 0) {
    if (estado !== 'vencida') return `Venció el ${fecha}`;
    const graciaHasta = formatearFechaDelPlan(suscripcion.graciaHasta, hoy);
    return `Venció el ${fecha} · puedes pagar hasta el ${graciaHasta}`;
  }
  if (plan === 'prueba') {
    const quedan =
      diasRestantes === 0
        ? 'hoy es el último día'
        : diasRestantes === 1
          ? 'queda 1 día'
          : `quedan ${diasRestantes} días`;
    return `Prueba gratis hasta el ${fecha} · ${quedan}`;
  }
  if (estado === 'por_vencer')
    return `Pagado hasta el ${fecha} · vence ${cuandoVence(diasRestantes)}`;
  return `Pagado hasta el ${fecha}`;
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
