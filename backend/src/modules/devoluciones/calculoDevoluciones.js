// @ts-check
// Cuentas de una devolución (SuperZenda), sin tocar la base: cuánto vale lo devuelto, cuánto sale
// en efectivo y cuántos puntos le corresponden al cliente.
//
// Regla: se devuelve lo que el cliente pagó de verdad. Si la línea tuvo una promoción (por
// ejemplo, un 3×2 de leche), el descuento se reparte entre todas sus unidades: devolver una de
// las tres leches devuelve dos tercios del precio, no el precio completo.
//
// Todo se reparte "por lo acumulado": la parte de una devolución es la parte de todo lo devuelto
// hasta ahora menos la parte de lo devuelto antes. Así, aunque cada devolución se redondee a
// pesos enteros, al devolver todo se devuelve exactamente lo que se pagó (ni un peso más).
import { aDecimal, redondear } from '../../lib/dinero.js';

/** @typedef {import('../../lib/dinero.js').ValorNumerico} ValorNumerico */
/** @typedef {import('../../lib/dinero.js').ValorDecimal} ValorDecimal */

/** Días después de la compra en que se aceptan devoluciones. */
export const DIAS_PARA_DEVOLVER = 30;

/**
 * La parte de `base` que corresponde a `acumulado` de `total`. Redondea a `decimales`, salvo
 * cuando ya es todo: entonces es `base` exacta.
 * @param {ValorNumerico} base Lo que se reparte (el valor de la línea, lo pagado con puntos...).
 * @param {ValorNumerico} acumulado Cuánto se lleva devuelto (unidades o pesos).
 * @param {ValorNumerico} total Cuánto hay en total (unidades o pesos).
 * @param {number} decimales 0 para pesos enteros y puntos.
 * @returns {ValorDecimal}
 */
export function parteAcumulada(base, acumulado, total, decimales = 0) {
  const totalDecimal = aDecimal(total);
  if (totalDecimal.isZero()) return aDecimal(0);
  if (aDecimal(acumulado).greaterThanOrEqualTo(totalDecimal)) return aDecimal(base);
  return redondear(aDecimal(base).times(acumulado).dividedBy(totalDecimal), decimales);
}

/**
 * Lo que vale devolver `cantidad` unidades de una línea de la venta, si antes ya se devolvieron
 * `devueltoAntes`.
 * @param {{ cantidad: ValorNumerico, precioUnitario: ValorNumerico, descuento: ValorNumerico }} linea
 * @param {ValorNumerico} devueltoAntes
 * @param {ValorNumerico} cantidad
 * @returns {ValorDecimal}
 */
export function valorDeLoDevuelto(linea, devueltoAntes, cantidad) {
  // Lo que pagó por la línea: precio × cantidad − descuento de la promoción.
  const pagado = aDecimal(linea.precioUnitario).times(linea.cantidad).minus(linea.descuento);
  const despues = aDecimal(devueltoAntes).plus(cantidad);
  return parteAcumulada(pagado, despues, linea.cantidad).minus(
    parteAcumulada(pagado, devueltoAntes, linea.cantidad),
  );
}

/**
 * Cómo se devuelve el valor: lo que pagó con puntos vuelve en puntos y el resto en efectivo.
 * También los puntos que ganó con la compra y que ya no le corresponden.
 * @param {object} venta
 * @param {ValorNumerico} venta.total Total de la venta.
 * @param {ValorNumerico} venta.pagadoConPuntos Pesos que pagó con puntos.
 * @param {number} venta.puntosUsados Puntos que usó para pagar.
 * @param {number} venta.puntosGanados Puntos que ganó con la compra.
 * @param {ValorNumerico} devueltoAntes Pesos devueltos antes en esta venta.
 * @param {ValorNumerico} valor Lo que vale esta devolución.
 * @returns {{ efectivo: ValorDecimal, puntosDevueltos: number, puntosQuitados: number }}
 */
export function repartoDeLaDevolucion(venta, devueltoAntes, valor) {
  const despues = aDecimal(devueltoAntes).plus(valor);
  /** @param {ValorNumerico} base */
  const parte = (base) =>
    parteAcumulada(base, despues, venta.total).minus(
      parteAcumulada(base, devueltoAntes, venta.total),
    );

  const enPuntos = parte(venta.pagadoConPuntos);
  return {
    efectivo: aDecimal(valor).minus(enPuntos),
    puntosDevueltos: parte(venta.puntosUsados).toNumber(),
    puntosQuitados: parte(venta.puntosGanados).toNumber(),
  };
}

/**
 * Hasta cuándo se puede devolver algo de una venta cobrada en `cobradaEn`.
 * @param {Date} cobradaEn
 * @returns {Date}
 */
export function fechaLimiteParaDevolver(cobradaEn) {
  return new Date(cobradaEn.getTime() + DIAS_PARA_DEVOLVER * 24 * 60 * 60 * 1000);
}
