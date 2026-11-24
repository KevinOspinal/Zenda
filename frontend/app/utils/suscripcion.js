// @ts-check
// Suscripción del negocio a Zenda: el aviso que ve el dueño según el estado, hasta cuándo va
// su plan, el enlace para escribirle a Zenda por WhatsApp y el resumen para la auditoría.
//
// El plan, el estado, las fechas y los días que quedan los calcula el backend (en
// `suscripcion` de GET /auth/yo y GET /negocios/actual). Aquí solo se convierten en textos.
import { aDecimal, formatearPesos } from './dinero.js';
import { diaEnColombia } from './fechas.js';
import { nombreDelModulo, ordenarModulos } from './modulos.js';
import { marcaDelNicho } from './nichos.js';

/**
 * En qué se diferencia el negocio de su plan (su plan personalizado).
 * @typedef {object} AjustesDelPlan
 * @property {string[]} modulosAgregados
 * @property {string[]} modulosQuitados
 * @property {number | null} maxUsuarios Null = el del plan.
 * @property {number | null} [maxCajas] SuperZenda: cajas activas propias. Null = el del plan.
 * @property {string | null} precioAcordado Null = el del plan.
 */

/**
 * @typedef {object} Suscripcion
 * @property {string} plan Clave del plan del catálogo ("restaurante").
 * @property {string} nombrePlan
 * @property {boolean} enPrueba El primer mes gratis, probando su plan.
 * @property {'mensual' | 'anual' | null} cicloPago Null en la prueba.
 * @property {string} precio Lo que paga por su ciclo (en la prueba, el del mes).
 * @property {string} venceEl Último día pagado, AAAA-MM-DD.
 * @property {string} graciaHasta Último día en que funciona sin pagar, AAAA-MM-DD.
 * @property {number} diasRestantes 0 si vence hoy; negativo si ya venció.
 * @property {boolean} suspendidaAMano
 * @property {'prueba' | 'al_dia' | 'por_vencer' | 'vencida' | 'suspendida'} estado
 * @property {AjustesDelPlan} ajustes
 */

/** WhatsApp de Zenda: para elegir un plan, renovarlo o reactivar una cuenta. */
export const WHATSAPP_ZENDA = Object.freeze({ numero: '573137977250', visible: '313 797 7250' });

/**
 * Nombre de los planes de siempre, para la auditoría (que solo guarda la clave). Incluye la
 * prueba, que antes era un plan: los registros viejos la traen.
 */
export const NOMBRES_PLAN = Object.freeze({
  prueba: 'Prueba gratis',
  esencial: 'Esencial',
  restaurante: 'Restaurante',
  pro: 'Pro',
});

/**
 * Nombre de un plan por su clave; si no es de los de siempre (un plan nuevo), su clave.
 * @param {string} clave
 */
export function nombreDelPlan(clave) {
  return NOMBRES_PLAN[/** @type {keyof typeof NOMBRES_PLAN} */ (clave)] ?? clave;
}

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
  const { estado, enPrueba, diasRestantes } = suscripcion;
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
      etiqueta: `Plan ${suscripcion.nombrePlan}`,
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
      etiqueta: enPrueba ? 'Prueba terminada' : 'Plan vencido',
      titulo: enPrueba ? `Tu prueba gratis terminó el ${vence}` : `Tu plan venció el ${vence}`,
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
 * "Venció el 19 de noviembre · puedes pagar hasta el 22 de noviembre". La consola de Zenda
 * habla del negocio (`deUnNegocio`): "puede pagar".
 * @param {Suscripcion} suscripcion
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 * @param {{ deUnNegocio?: boolean }} [opciones]
 */
export function vigenciaDelPlan(suscripcion, hoy = diaEnColombia(), { deUnNegocio = false } = {}) {
  const { estado, enPrueba, diasRestantes } = suscripcion;
  const fecha = formatearFechaDelPlan(suscripcion.venceEl, hoy);

  if (diasRestantes < 0) {
    if (estado !== 'vencida') return `Venció el ${fecha}`;
    const graciaHasta = formatearFechaDelPlan(suscripcion.graciaHasta, hoy);
    return `Venció el ${fecha} · ${deUnNegocio ? 'puede' : 'puedes'} pagar hasta el ${graciaHasta}`;
  }
  if (enPrueba) {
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
 * Enlace para escribirle a Zenda por WhatsApp con el mensaje listo. El mensaje nombra la marca
 * del negocio (Zenda o SuperZenda) para que el equipo sepa de entrada de qué tipo es.
 * @param {{ nombre?: string, nit?: string, tipoNegocio?: string }} negocio
 * @param {'elegir' | 'renovar' | 'reactivar' | 'agregar_modulo'} motivo
 * @param {string} [modulo] Con `agregar_modulo`: la clave del módulo que quiere.
 */
export function enlaceWhatsAppZenda(negocio, motivo, modulo = '') {
  const deQuien = negocio.nombre
    ? `de ${negocio.nombre}${negocio.nit ? ` (NIT ${negocio.nit})` : ''}`
    : `del negocio con NIT ${negocio.nit ?? ''}`;
  const marca = marcaDelNicho(negocio.tipoNegocio);
  const mensajes = {
    elegir: `Hola, soy ${deQuien} y quiero elegir mi plan de ${marca}.`,
    renovar: `Hola, soy ${deQuien} y quiero renovar mi plan de ${marca}.`,
    reactivar: `Hola, soy ${deQuien} y quiero reactivar la cuenta en ${marca}.`,
    agregar_modulo: `Hola, soy ${deQuien} y quiero agregar ${nombreDelModulo(modulo)} a mi plan de ${marca}.`,
  };
  return `https://wa.me/${WHATSAPP_ZENDA.numero}?text=${encodeURIComponent(mensajes[motivo])}`;
}

/**
 * Una suscripción como la guarda la auditoría (registrar_pago_suscripcion y
 * cambiar_suscripcion guardan la de antes y la de ahora). Los registros de antes de los planes
 * personalizados no traen los ajustes, y en ellos la prueba era el plan `prueba`.
 * @typedef {object} SuscripcionGuardada
 * @property {string} plan
 * @property {'mensual' | 'anual' | null} cicloPago
 * @property {string} venceEl
 * @property {boolean} [suspendida]
 * @property {string[]} [modulosAgregados]
 * @property {string[]} [modulosQuitados]
 * @property {number | null} [maxUsuarios]
 * @property {number | null} [maxCajas]
 * @property {string | null} [precioAcordado]
 */

/**
 * Indica si un dato de la auditoría es una suscripción guardada.
 * @param {unknown} valor
 * @returns {valor is SuscripcionGuardada}
 */
export function esSuscripcionGuardada(valor) {
  return typeof valor === 'object' && valor !== null && 'plan' in valor && 'venceEl' in valor;
}

/**
 * Lo que tiene distinto a su plan, en palabras: "con Domicilios, sin Inventario, 5 usuarios,
 * $85.000". Vacío si nada.
 * @param {SuscripcionGuardada} datos
 */
function ajustesEnPalabras(datos) {
  const partes = [
    ...(datos.modulosAgregados ?? []).map((modulo) => `con ${nombreDelModulo(modulo)}`),
    ...(datos.modulosQuitados ?? []).map((modulo) => `sin ${nombreDelModulo(modulo)}`),
  ];
  if (datos.maxUsuarios) {
    partes.push(datos.maxUsuarios === 1 ? '1 usuario' : `${datos.maxUsuarios} usuarios`);
  }
  if (datos.maxCajas) partes.push(datos.maxCajas === 1 ? '1 caja' : `${datos.maxCajas} cajas`);
  if (datos.precioAcordado) partes.push(formatearPesos(datos.precioAcordado));
  return partes.join(', ');
}

/**
 * Una suscripción en una línea, para la auditoría: "Restaurante mensual, hasta el 19 de enero
 * de 2027", "Restaurante en prueba, hasta el 19 de diciembre, suspendida" o "Esencial
 * mensual, hasta el 19 de enero de 2027 (con Domicilios, 5 usuarios, $85.000)".
 * @param {SuscripcionGuardada} datos
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 */
export function resumenDeSuscripcion(datos, hoy = diaEnColombia()) {
  // La prueba es no tener ciclo; en los registros viejos, el plan `prueba` ya lo dice.
  let ciclo = '';
  if (datos.cicloPago) ciclo = ` ${NOMBRES_CICLO[datos.cicloPago].toLowerCase()}`;
  else if (datos.plan !== 'prueba') ciclo = ' en prueba';
  const suspendida = datos.suspendida ? ', suspendida' : '';
  const ajustes = ajustesEnPalabras(datos);
  return `${nombreDelPlan(datos.plan)}${ciclo}, hasta el ${formatearFechaDelPlan(datos.venceEl, hoy)}${suspendida}${ajustes ? ` (${ajustes})` : ''}`;
}

/**
 * Lo que escribe Zenda en "Personalizar el plan": los módulos encendidos, el límite de usuarios
 * y el precio acordado (vacíos = los del plan).
 * @typedef {object} PlanPersonalizado
 * @property {string[]} modulos
 * @property {string | number | null} maxUsuarios
 * @property {string | number | null} [maxCajas] Solo SuperZenda (sin él, no se cambia).
 * @property {string} precioAcordado Como lo entrega CampoDinero ("85000").
 */

/**
 * @typedef {{ modulos?: string[], maxUsuarios?: number | null, maxCajas?: number | null,
 *   precioAcordado?: string | null }} CambiosDelPlanPersonalizado
 */

/**
 * Lo que cambió en el plan personalizado, como lo recibe PATCH /negocios/actual/suscripcion.
 * Solo va lo que cambió; un límite o un precio vacío vuelve al del plan (null).
 * @param {{ modulos: string[], ajustes: AjustesDelPlan }} actual Los módulos activos y los
 *   ajustes que tiene el negocio.
 * @param {PlanPersonalizado} datos
 * @returns {CambiosDelPlanPersonalizado}
 */
export function cambiosDelPlanPersonalizado(actual, datos) {
  /** @type {CambiosDelPlanPersonalizado} */
  const cambios = {};

  // 1. Módulos: los interruptores, en el orden de siempre.
  const modulos = ordenarModulos(datos.modulos);
  if (modulos.join() !== ordenarModulos(actual.modulos).join()) cambios.modulos = modulos;

  // 2. Límite de usuarios.
  const textoLimite = String(datos.maxUsuarios ?? '').trim();
  const maxUsuarios = textoLimite === '' ? null : Number(textoLimite);
  if (maxUsuarios !== actual.ajustes.maxUsuarios) cambios.maxUsuarios = maxUsuarios;

  // 3. Límite de cajas (solo SuperZenda: un restaurante no lo trae en el formulario).
  if (datos.maxCajas !== undefined) {
    const textoCajas = String(datos.maxCajas ?? '').trim();
    const maxCajas = textoCajas === '' ? null : Number(textoCajas);
    if (maxCajas !== (actual.ajustes.maxCajas ?? null)) cambios.maxCajas = maxCajas;
  }

  // 4. Precio acordado (se compara como dinero: "85000" es igual a "85000.00").
  const precio = datos.precioAcordado === '' ? null : datos.precioAcordado;
  const antes = actual.ajustes.precioAcordado;
  const igual =
    precio === null || antes === null ? precio === antes : aDecimal(precio).equals(antes);
  if (!igual) cambios.precioAcordado = precio;

  return cambios;
}
