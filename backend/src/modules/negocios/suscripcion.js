// @ts-check
// Suscripción del negocio a Zenda: su plan (con los ajustes de ese negocio), en qué estado
// está según el último día pagado, y hasta cuándo queda pagado al registrar un pago.
//
// Estados (se calculan con la fecha de hoy en Colombia; no se guardan):
// - prueba: el primer mes gratis, en el que el negocio prueba su plan. Se reconoce porque aún
//   no tiene ciclo de pago (nunca ha pagado). Todo lo de su plan funciona.
// - al_dia: pagó y le quedan más de DIAS_DE_AVISO días. Todo funciona.
// - por_vencer: le quedan DIAS_DE_AVISO días o menos. Todo funciona; el dueño ve un aviso.
// - vencida: pasó la fecha, pero está dentro de los DIAS_DE_GRACIA. Todo funciona, con un
//   aviso en rojo: así un pago que llega un día tarde no apaga el sistema en pleno servicio.
// - suspendida: pasaron los días de gracia, o Zenda la suspendió a mano. Nadie del negocio
//   puede ingresar, salvo el administrador de Zenda (para registrar el pago). No se borra nada.
import { diasEntre, hoyEnColombia, sumarDias, sumarMeses, textoDeFecha } from '../../lib/fechas.js';
import {
  CAMPOS_PLAN,
  limiteDeCajas,
  limiteDeUsuarios,
  modulosActivos,
  ordenarModulos,
  precioDelNegocio,
} from './planDelNegocio.js';

/** Desde cuántos días antes del vencimiento se avisa al dueño. */
export const DIAS_DE_AVISO = 7;

/** Días después del vencimiento en los que el negocio todavía puede trabajar. */
export const DIAS_DE_GRACIA = 3;

/** Meses que paga cada ciclo. */
export const MESES_POR_CICLO = Object.freeze({ mensual: 1, anual: 12 });

/** @typedef {'mensual' | 'anual'} CicloPago */
/** @typedef {'prueba' | 'al_dia' | 'por_vencer' | 'vencida' | 'suspendida'} EstadoSuscripcion */
/** @typedef {import('./planDelNegocio.js').PlanDelCatalogo} PlanDelCatalogo */
/** @typedef {import('./planDelNegocio.js').AjustesDelPlan} AjustesDelPlan */

/**
 * Lo que decide el estado de la suscripción: el ciclo, la fecha y la suspensión a mano.
 * @typedef {object} FechasDeSuscripcion
 * @property {CicloPago | null} cicloPago Null mientras está en prueba.
 * @property {Date} venceEl Último día pagado (columna DATE).
 * @property {boolean} suspendida Zenda la suspendió a mano.
 */

/**
 * La suscripción como está guardada en la tabla tenants, con su plan del catálogo.
 * @typedef {FechasDeSuscripcion & AjustesDelPlan & {
 *   plan: string,
 *   planDeZenda: PlanDelCatalogo,
 * }} DatosSuscripcion
 */

/** Campos que decide el estado (por ejemplo, para saber si la cuenta está suspendida). */
export const CAMPOS_ESTADO_SUSCRIPCION = /** @type {const} */ ({
  cicloPago: true,
  venceEl: true,
  suspendida: true,
});

/**
 * Campos de la suscripción para pedirlos con `select` de Prisma (incluye el plan). Va también
 * el tipo de negocio: decide qué planes y qué módulos puede tener, y la app lo usa para su marca
 * y sus pantallas (sale suelto en el negocio, no dentro de `suscripcion`).
 */
export const CAMPOS_SUSCRIPCION = /** @type {const} */ ({
  tipoNegocio: true,
  plan: true,
  cicloPago: true,
  venceEl: true,
  suspendida: true,
  modulosAgregados: true,
  modulosQuitados: true,
  maxUsuarios: true,
  maxCajas: true,
  precioAcordado: true,
  planDeZenda: { select: CAMPOS_PLAN },
});

/**
 * Indica si el negocio está en la prueba gratis: aún no tiene ciclo de pago.
 * @param {Pick<FechasDeSuscripcion, 'cicloPago'>} datos
 */
export function estaEnPrueba({ cicloPago }) {
  return cicloPago === null;
}

/**
 * Estado de la suscripción en una fecha.
 * @param {FechasDeSuscripcion} datos
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 * @returns {EstadoSuscripcion}
 */
export function estadoDeSuscripcion(datos, hoy = hoyEnColombia()) {
  const diasRestantes = diasEntre(hoy, textoDeFecha(datos.venceEl));
  if (datos.suspendida || diasRestantes < -DIAS_DE_GRACIA) return 'suspendida';
  if (diasRestantes < 0) return 'vencida';
  if (estaEnPrueba(datos)) return 'prueba';
  if (diasRestantes <= DIAS_DE_AVISO) return 'por_vencer';
  return 'al_dia';
}

/**
 * Indica si nadie del negocio (salvo el administrador de Zenda) puede ingresar.
 * @param {FechasDeSuscripcion} datos
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 */
export function estaSuspendida(datos, hoy = hoyEnColombia()) {
  return estadoDeSuscripcion(datos, hoy) === 'suspendida';
}

/**
 * La suscripción lista para la app: el plan, lo que paga, las fechas, el estado y los ajustes
 * de este negocio. La app muestra los avisos con estos datos; no calcula nada.
 * @param {DatosSuscripcion} datos
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 */
export function presentarSuscripcion(datos, hoy = hoyEnColombia()) {
  const venceEl = textoDeFecha(datos.venceEl);
  return {
    plan: datos.plan,
    nombrePlan: datos.planDeZenda.nombre,
    enPrueba: estaEnPrueba(datos),
    cicloPago: datos.cicloPago,
    // Lo que paga por su ciclo (el mensual mientras está en prueba).
    precio: precioDelNegocio(datos.planDeZenda, datos, datos.cicloPago),
    venceEl,
    // Último día en que funciona si no paga: desde el día siguiente queda suspendida.
    graciaHasta: sumarDias(venceEl, DIAS_DE_GRACIA),
    // 0 si vence hoy; negativo si ya venció.
    diasRestantes: diasEntre(hoy, venceEl),
    suspendidaAMano: datos.suspendida,
    estado: estadoDeSuscripcion(datos, hoy),
    // En qué se diferencia este negocio de su plan (vacío y null si en nada).
    ajustes: {
      modulosAgregados: ordenarModulos(datos.modulosAgregados),
      modulosQuitados: ordenarModulos(datos.modulosQuitados),
      maxUsuarios: datos.maxUsuarios,
      maxCajas: datos.maxCajas,
      precioAcordado: datos.precioAcordado,
    },
  };
}

/**
 * Un registro de tenants (pedido con CAMPOS_SUSCRIPCION y otros campos) listo para la app: los
 * campos guardados de la suscripción no salen sueltos, sino en `suscripcion`, junto con los
 * módulos activos del negocio y su límite de usuarios.
 * @template {DatosSuscripcion} T
 * @param {T} registro
 * @param {string} [hoy] AAAA-MM-DD en Colombia. Por defecto, hoy.
 */
export function presentarConSuscripcion(registro, hoy = hoyEnColombia()) {
  const {
    plan,
    cicloPago,
    venceEl,
    suspendida,
    modulosAgregados,
    modulosQuitados,
    maxUsuarios,
    maxCajas,
    precioAcordado,
    planDeZenda,
    ...negocio
  } = registro;
  /** @type {DatosSuscripcion} */
  const datos = {
    plan,
    cicloPago,
    venceEl,
    suspendida,
    modulosAgregados,
    modulosQuitados,
    maxUsuarios,
    maxCajas,
    precioAcordado,
    planDeZenda,
  };
  return {
    ...negocio,
    suscripcion: presentarSuscripcion(datos, hoy),
    // Lo que la app usa para mostrar u ocultar pantallas; el backend lo vuelve a validar.
    modulos: modulosActivos(planDeZenda.modulos, datos),
    // Null = usuarios ilimitados.
    maxUsuarios: limiteDeUsuarios(planDeZenda, datos),
    // Cajas activas que puede tener un supermercado (SuperZenda). Null = ilimitadas.
    maxCajas: limiteDeCajas(planDeZenda, datos),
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
 * @param {FechasDeSuscripcion} datos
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
