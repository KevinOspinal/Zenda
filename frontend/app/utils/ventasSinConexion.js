// @ts-check
// Cuentas de las ventas hechas sin internet (fase S7), sin Vue ni el API:
// - El cambio que se le dio al cliente (con internet lo calcula el API).
// - Si un precio cambió antes de enviarla: los pagos ajustados al total de hoy. Lo que cambia
//   va al pago en efectivo (o al primero), y la diferencia con lo que de verdad entró a la caja
//   se ve en el arqueo.
// Se prueban en tests/unit/ventasSinConexion.test.js.
import { aDecimal, montoComoTexto, sumar } from './dinero.js';

/**
 * @typedef {{ metodo: string, monto: string, recibido?: string, referencia?: string }} PagoDeVenta
 */

/**
 * El cambio de una venta: lo recibido en efectivo menos lo que se cobró.
 * @param {PagoDeVenta[]} pagos
 */
export function cambioDeLosPagos(pagos) {
  return sumar(
    pagos
      .filter((pago) => pago.recibido)
      .map((pago) => aDecimal(pago.recibido ?? '0').minus(pago.monto)),
  ).toFixed(2);
}

/**
 * Los pagos de una venta guardada ajustados a su total de hoy. Null si no se puede (el pago
 * quedaría en cero o negativo).
 * @param {PagoDeVenta[]} pagos
 * @param {import('./dinero.js').ValorDinero} totalNuevo
 * @returns {PagoDeVenta[] | null}
 */
export function pagosConElTotalNuevo(pagos, totalNuevo) {
  const diferencia = aDecimal(totalNuevo).minus(sumar(pagos.map((pago) => pago.monto)));
  if (diferencia.isZero()) return pagos;
  const indice = Math.max(
    pagos.findIndex((pago) => pago.metodo === 'efectivo'),
    0,
  );
  const ajustado = /** @type {PagoDeVenta} */ (pagos[indice]);
  const monto = aDecimal(ajustado.monto).plus(diferencia);
  if (monto.lessThanOrEqualTo(0)) return null;
  // Lo recibido ya no alcanza si el total subió: se quita (el cambio ya se dio).
  const { recibido, ...resto } = ajustado;
  const conRecibido = recibido && aDecimal(recibido).greaterThanOrEqualTo(monto);
  return pagos.map((pago, posicion) =>
    posicion === indice
      ? { ...resto, monto: montoComoTexto(monto), ...(conRecibido ? { recibido } : {}) }
      : pago,
  );
}
