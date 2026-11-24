// @ts-check
// Lógica de los puntos por compra de SuperZenda que no depende de la pantalla:
// - En el cobro: cuánto se paga con puntos, si le alcanzan y cuántos gana con la compra.
// - "Pagar con sus puntos": cómo quedan los pagos (puntos y el resto en efectivo).
// El API es quien decide: si los puntos cambiaron mientras se cobraba, responde
// PUNTOS_INSUFICIENTES. Las cuentas aquí son solo para mostrar.
// Funciones puras, sin Vue ni el API, para probarlas fácil (tests/unit/puntos.test.js).
import { Decimal, aDecimal, formatearPesos, montoComoTexto, sumar } from './dinero.js';

/**
 * Un cliente con sus puntos, como lo mandan GET /puntos y GET /puntos/:clienteId.
 * @typedef {object} ClienteConPuntos
 * @property {string} id
 * @property {string} nombre
 * @property {string} tipoDocumento
 * @property {string} numeroDocumento
 * @property {string | null} telefono
 * @property {number} puntos
 * @property {string | null} valorEnPesos Lo que valen al pagar (null: no se paga con puntos).
 */

/**
 * Las reglas del programa del negocio (null: esa parte está apagada).
 * @typedef {{ pesosPorPunto: string | null, valorDelPunto: string | null }} ReglasDePuntos
 */

/** El texto de un campo de dinero como Decimal ('' o inválido: cero). */
function valor(texto) {
  try {
    return texto ? aDecimal(texto) : new Decimal(0);
  } catch {
    return new Decimal(0);
  }
}

/**
 * "1.250 puntos", "1 punto".
 * @param {number} cantidad
 */
export function formatearPuntos(cantidad) {
  return `${new Intl.NumberFormat('es-CO').format(cantidad)} ${cantidad === 1 ? 'punto' : 'puntos'}`;
}

/**
 * Cuánto de la venta se paga con puntos: la suma de los pagos con el método puntos.
 * @param {{ metodo: string, monto: string }[]} pagos
 */
export function montoConPuntos(pagos) {
  return sumar(pagos.filter((pago) => pago.metodo === 'puntos').map((pago) => valor(pago.monto)));
}

/**
 * Lo que impide pagar con puntos, o null si se puede (o no se paga con puntos).
 * @param {object} datos
 * @param {{ metodo: string, monto: string }[]} datos.pagos
 * @param {{ nombre: string } | null} datos.cliente El elegido en el cobro.
 * @param {ClienteConPuntos | null} datos.cuenta Sus puntos, cuando ya se cargaron.
 */
export function problemaDePuntos({ pagos, cliente, cuenta }) {
  const conPuntos = montoConPuntos(pagos);
  if (!conPuntos.greaterThan(0)) return null;
  if (!cliente) return 'Elige al cliente que paga con sus puntos';
  if (!cuenta) return null; // Aún se están cargando: el botón espera.
  if (cuenta.valorEnPesos === null) return 'El programa de puntos no deja pagar con puntos';
  if (conPuntos.greaterThan(aDecimal(cuenta.valorEnPesos))) {
    return `${cuenta.nombre} tiene ${formatearPuntos(cuenta.puntos)}: alcanzan para ${formatearPesos(cuenta.valorEnPesos)}.`;
  }
  return null;
}

/**
 * Los puntos que gana con lo que paga con dinero, hacia abajo (como el API).
 * @param {import('./dinero.js').ValorDinero} conDinero
 * @param {string | null} pesosPorPunto
 */
export function puntosQueGana(conDinero, pesosPorPunto) {
  if (!pesosPorPunto || !aDecimal(pesosPorPunto).greaterThan(0)) return 0;
  return Decimal.max(aDecimal(conDinero), 0).dividedBy(pesosPorPunto).floor().toNumber();
}

/**
 * Los pagos para "pagar con sus puntos": todo lo que alcancen con puntos y, si falta, el resto
 * en efectivo. Sin puntos que valgan algo, los pagos no cambian.
 * @param {import('./dinero.js').ValorDinero} aPagar
 * @param {string | null} valorEnPesos Lo que valen sus puntos.
 * @returns {import('./caja.js').PagoEnPantalla[] | null}
 */
export function pagosConPuntos(aPagar, valorEnPesos) {
  const disponible = valor(valorEnPesos ?? '');
  if (!disponible.greaterThan(0)) return null;
  const total = aDecimal(aPagar);
  const conPuntos = Decimal.min(disponible, total);
  /** @type {import('./caja.js').PagoEnPantalla[]} */
  const pagos = [
    { metodo: 'puntos', monto: montoComoTexto(conPuntos), recibido: '', referencia: '' },
  ];
  const resto = total.minus(conPuntos);
  if (resto.greaterThan(0)) {
    pagos.push({ metodo: 'efectivo', monto: montoComoTexto(resto), recibido: '', referencia: '' });
  }
  return pagos;
}

/** Los movimientos del historial, con su apariencia. */
export const TIPOS_MOVIMIENTO_PUNTOS = Object.freeze({
  ganados: { etiqueta: 'Ganó con una compra', icono: 'i-lucide-star' },
  usados: { etiqueta: 'Pagó con puntos', icono: 'i-lucide-shopping-cart' },
  anulacion: { etiqueta: 'Venta anulada', icono: 'i-lucide-undo-2' },
});
