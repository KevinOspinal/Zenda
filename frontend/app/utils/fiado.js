// @ts-check
// Lógica del fiado de SuperZenda que no depende de la pantalla:
// - En el cobro: cuánto se fía y si se puede (a quién, con qué cupo).
// - Al recibir un abono: si el monto está bien.
// - En las cuentas: cómo va cada cliente (al día, con deuda, sin cupo).
// El API es quien decide: si el cupo cambió mientras se cobraba, responde CUPO_EXCEDIDO.
// Funciones puras, sin Vue ni el API, para probarlas fácil (tests/unit/fiado.test.js).
import { Decimal, aDecimal, formatearPesos, sumar } from './dinero.js';

/**
 * La cuenta de fiado de un cliente, como la mandan GET /fiado y GET /fiado/:clienteId.
 * @typedef {object} CuentaDeFiado
 * @property {string} id
 * @property {string} nombre
 * @property {string} tipoDocumento
 * @property {string} numeroDocumento
 * @property {string | null} telefono
 * @property {string | null} cupoFiado Lo máximo que se le fía (null: no se le fía).
 * @property {string} saldoFiado Lo que debe.
 * @property {string | null} disponible Lo que aún se le puede fiar (null: sin cupo).
 * @property {string | null} [ultimoAbonoEn]
 */

/** Cómo se puede abonar (como en el backend). */
export const METODOS_DE_ABONO = Object.freeze(['efectivo', 'tarjeta', 'transferencia', 'otro']);

/** El texto de un campo de dinero como Decimal ('' o inválido: cero). */
function valor(texto) {
  try {
    return texto ? aDecimal(texto) : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

/**
 * Cuánto de la venta se fía: la suma de los pagos con el método fiado.
 * @param {{ metodo: string, monto: string }[]} pagos
 */
export function montoFiado(pagos) {
  return sumar(pagos.filter((pago) => pago.metodo === 'fiado').map((pago) => valor(pago.monto)));
}

/**
 * Lo que impide fiar esta venta, o null si se puede (o no se fía nada).
 * @param {object} datos
 * @param {{ metodo: string, monto: string }[]} datos.pagos
 * @param {{ nombre: string } | null} datos.cliente El elegido en el cobro.
 * @param {CuentaDeFiado | null} datos.cuenta Su cuenta, cuando ya se cargó.
 */
export function problemaDelFiado({ pagos, cliente, cuenta }) {
  const fiado = montoFiado(pagos);
  if (!fiado.greaterThan(0)) return null;
  if (!cliente) return 'Elige a quién se le fía';
  if (!cuenta) return null; // Aún se está cargando: el botón espera.
  if (cuenta.disponible === null) {
    return `A ${cuenta.nombre} no se le fía: la gerencia le da el cupo en Fiado.`;
  }
  if (fiado.greaterThan(aDecimal(cuenta.disponible))) {
    return `A ${cuenta.nombre} solo le quedan ${formatearPesos(cuenta.disponible)} de cupo.`;
  }
  return null;
}

/**
 * Lo que está mal en el monto de un abono, o null si está bien.
 * @param {string} monto Como se escribió.
 * @param {string} saldo Lo que debe el cliente.
 */
export function problemaDelAbono(monto, saldo) {
  if (!valor(saldo).greaterThan(0)) return 'No debe nada';
  const abono = valor(monto);
  if (!abono.greaterThan(0)) return 'Escribe cuánto abona';
  if (abono.greaterThan(aDecimal(saldo))) {
    return `Es más de lo que debe (${formatearPesos(saldo)})`;
  }
  return null;
}

/**
 * Cómo va la cuenta, para el chip de la lista.
 * @param {Pick<CuentaDeFiado, 'cupoFiado' | 'saldoFiado' | 'disponible'>} cuenta
 * @returns {{ etiqueta: string, color: 'success' | 'warning' | 'error' | 'neutral', icono: string }}
 */
export function estadoDeLaCuenta({ cupoFiado, saldoFiado, disponible }) {
  const debe = valor(saldoFiado).greaterThan(0);
  if (cupoFiado === null) {
    return debe
      ? { etiqueta: 'Debe, sin cupo', color: 'error', icono: 'i-lucide-ban' }
      : { etiqueta: 'Sin cupo', color: 'neutral', icono: 'i-lucide-ban' };
  }
  if (!debe) return { etiqueta: 'Al día', color: 'success', icono: 'i-lucide-circle-check' };
  if (!valor(disponible).greaterThan(0)) {
    return { etiqueta: 'Cupo agotado', color: 'error', icono: 'i-lucide-circle-alert' };
  }
  return { etiqueta: 'Con deuda', color: 'warning', icono: 'i-lucide-notebook-pen' };
}

/**
 * Cuánto del cupo ya se usó, de 0 a 100 (para la barra). Sin cupo: null.
 * @param {Pick<CuentaDeFiado, 'cupoFiado' | 'saldoFiado'>} cuenta
 */
export function usoDelCupo({ cupoFiado, saldoFiado }) {
  if (cupoFiado === null) return null;
  const cupo = valor(cupoFiado);
  if (!cupo.greaterThan(0)) return 100;
  return Decimal.min(valor(saldoFiado).dividedBy(cupo).times(100), 100).round().toNumber();
}

/** Los movimientos de la cuenta, con su apariencia. */
export const TIPOS_MOVIMIENTO_FIADO = Object.freeze({
  venta: { etiqueta: 'Compra fiada', icono: 'i-lucide-shopping-cart' },
  abono: { etiqueta: 'Abono', icono: 'i-lucide-hand-coins' },
  anulacion: { etiqueta: 'Venta anulada', icono: 'i-lucide-undo-2' },
});
