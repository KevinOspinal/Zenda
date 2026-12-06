// @ts-check
// Las cajas:
// - SuperZenda: cuál se elige sola para un equipo y si una persona puede usar una caja.
// - Retiros, egresos y aperturas del cajón (en los dos tipos de negocio): cómo se llaman, su
//   ícono y la revisión del monto antes de enviarlo. La revisión es ayuda visual: el API vuelve a
//   revisar que no se saque más efectivo del que debe haber. En un restaurante el egreso se
//   llama "gasto", que es como lo dice la gente (el hielo, el gas, un mandado).
import { aDecimal, esMontoValido, formatearPesos } from './dinero.js';

/** @typedef {'retiro' | 'egreso' | 'apertura_cajon'} TipoMovimientoCaja */

/**
 * Cada tipo de movimiento: su nombre en pantalla y en el papel, su ícono, qué es y si lleva
 * monto o motivo. `accion` y `ayuda` son cortos, para los botones de la caja.
 * @type {Readonly<Record<TipoMovimientoCaja, { etiqueta: string, titulo: string, accion: string,
 *   ayuda: string, enPapel: string, icono: string, descripcion: string, conMonto: boolean,
 *   motivoObligatorio: boolean }>>}
 */
export const TIPOS_MOVIMIENTO_CAJA = Object.freeze({
  retiro: {
    etiqueta: 'Retiro',
    titulo: 'Retiro de efectivo',
    accion: 'Retiro',
    ayuda: 'Guardar efectivo aparte',
    enPapel: 'RETIRO DE EFECTIVO',
    icono: 'i-lucide-vault',
    descripcion: 'Sacar efectivo del cajón para guardarlo',
    conMonto: true,
    motivoObligatorio: false,
  },
  egreso: {
    etiqueta: 'Egreso',
    titulo: 'Pagar con el efectivo de la caja',
    accion: 'Egreso',
    ayuda: 'Pagar algo con la caja',
    enPapel: 'EGRESO DE CAJA',
    icono: 'i-lucide-banknote-arrow-up',
    descripcion: 'Pagar algo con el efectivo del cajón',
    conMonto: true,
    motivoObligatorio: true,
  },
  apertura_cajon: {
    etiqueta: 'Cajón abierto',
    titulo: 'Abrir el cajón',
    accion: 'Abrir el cajón',
    ayuda: 'Sin vender, para dar cambio',
    enPapel: 'APERTURA DEL CAJÓN',
    icono: 'i-lucide-package-open',
    descripcion: 'Abrir el cajón sin vender, por ejemplo para dar cambio',
    conMonto: false,
    motivoObligatorio: false,
  },
});

/**
 * Lo que cambia en un restaurante: el egreso se llama "gasto".
 * @type {Readonly<Partial<Record<TipoMovimientoCaja, Partial<DatosDelMovimiento>>>>}
 */
const EN_UN_RESTAURANTE = Object.freeze({
  egreso: {
    etiqueta: 'Gasto',
    titulo: 'Pagar un gasto con la caja',
    accion: 'Gasto',
    ayuda: 'Hielo, gas, un mandado',
    enPapel: 'GASTO DE CAJA',
    descripcion: 'Pagar un gasto con el efectivo del cajón',
  },
});

/** @typedef {typeof TIPOS_MOVIMIENTO_CAJA[TipoMovimientoCaja]} DatosDelMovimiento */

/**
 * Cómo se llama y se muestra un movimiento en un tipo de negocio.
 * @param {TipoMovimientoCaja} tipo
 * @param {string | null | undefined} tipoNegocio 'restaurante' o 'supermercado'.
 * @returns {DatosDelMovimiento}
 */
export function datosDelMovimiento(tipo, tipoNegocio) {
  const datos = TIPOS_MOVIMIENTO_CAJA[tipo];
  return tipoNegocio === 'supermercado' ? datos : { ...datos, ...EN_UN_RESTAURANTE[tipo] };
}

/**
 * Cómo se les dice a los egresos en un tipo de negocio, en singular y en plural.
 * @param {string | null | undefined} tipoNegocio
 */
export function nombreDelEgreso(tipoNegocio) {
  return tipoNegocio === 'supermercado'
    ? { uno: 'egreso', varios: 'egresos' }
    : { uno: 'gasto', varios: 'gastos' };
}

/** Máximo de caracteres del motivo (como en el API). */
export const MAXIMO_MOTIVO = 200;

/**
 * Qué le falta al monto de un retiro o un egreso, o null si está bien.
 * @param {string} monto Lo que se escribió.
 * @param {string | null | undefined} efectivoEsperado Lo que debe haber en el cajón.
 * @returns {string | null}
 */
export function problemaDelMontoDeCaja(monto, efectivoEsperado) {
  if (!monto || !esMontoValido(monto) || aDecimal(monto).lessThanOrEqualTo(0)) {
    return 'Escribe cuánto';
  }
  if (efectivoEsperado && aDecimal(monto).greaterThan(efectivoEsperado)) {
    return `En el cajón debe haber ${formatearPesos(efectivoEsperado)}: no se puede sacar más`;
  }
  return null;
}

/**
 * @typedef {{ id: string, nombre: string, activa: boolean,
 *   turno: { abiertoPor: { id: string, nombre: string } } | null }} CajaConTurno
 */

/**
 * La caja que se elige sola para un equipo, o null si hay que preguntar:
 * 1. La que la persona tiene abierta (solo puede tener una abierta).
 * 2. Si el negocio tiene una sola caja activa, esa.
 * @template {CajaConTurno} T
 * @param {T[]} cajas
 * @param {string | null | undefined} usuarioId
 * @returns {T | null}
 */
export function cajaSugeridaParaElEquipo(cajas, usuarioId) {
  const activas = cajas.filter((caja) => caja.activa);
  const laSuya = usuarioId
    ? activas.find((caja) => caja.turno?.abiertoPor.id === usuarioId)
    : undefined;
  if (laSuya) return laSuya;
  return activas.length === 1 ? (activas[0] ?? null) : null;
}

/**
 * Si una persona puede usar una caja en su equipo. Un cajero no usa la que abrió otra persona
 * (el API responde CAJA_DE_OTRA_PERSONA); el supervisor, el administrador y el dueño, sí.
 * @param {CajaConTurno} caja
 * @param {{ usuarioId: string | null | undefined, autoriza: boolean }} persona
 */
export function puedeUsarLaCaja(caja, { usuarioId, autoriza }) {
  return autoriza || !caja.turno || caja.turno.abiertoPor.id === usuarioId;
}
