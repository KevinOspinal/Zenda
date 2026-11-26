// @ts-check
// Cuentas de una devolución en pantalla (SuperZenda): cuánto vale lo que se devuelve y cuánto
// sale del cajón, y el cambio (lo devuelto queda como saldo a favor para la venta nueva).
// Son ayuda visual con las mismas reglas del servidor, que es quien hace la cuenta de verdad:
// - Se devuelve lo que el cliente pagó: el descuento de la promoción se reparte entre todas las
//   unidades de la línea (devolver una leche de un 3×2 devuelve dos tercios de su precio).
// - Se reparte "por lo acumulado" y a pesos enteros: al devolver todo, cuadra exacto.
import { Decimal, aDecimal, sumar } from './dinero.js';

/** @typedef {import('./dinero.js').ValorDinero} ValorDinero */

/** Días después de la compra en que se aceptan devoluciones (igual que en el servidor). */
export const DIAS_PARA_DEVOLVER = 30;

/**
 * Si una venta cobrada en `cobradaEn` todavía está en el plazo para devolver.
 * @param {string | Date} cobradaEn
 * @param {Date} [ahora]
 */
export function dentroDelPlazoParaDevolver(cobradaEn, ahora = new Date()) {
  const limite = new Date(cobradaEn).getTime() + DIAS_PARA_DEVOLVER * 24 * 60 * 60 * 1000;
  return ahora.getTime() <= limite;
}

/**
 * La parte de `base` que corresponde a `acumulado` de `total`, a pesos enteros. Si ya es todo,
 * es `base` exacta.
 * @param {ValorDinero} base
 * @param {ValorDinero} acumulado
 * @param {ValorDinero} total
 */
export function parteAcumulada(base, acumulado, total) {
  const totalDecimal = aDecimal(total);
  if (totalDecimal.isZero()) return new Decimal(0);
  if (aDecimal(acumulado).greaterThanOrEqualTo(totalDecimal)) return aDecimal(base);
  return aDecimal(base)
    .times(aDecimal(acumulado))
    .dividedBy(totalDecimal)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_EVEN);
}

/**
 * Lo que vale devolver `cantidad` unidades de una línea de la venta.
 * @param {{ cantidad: ValorDinero, precioUnitario: ValorDinero, descuento: ValorDinero,
 *   devuelto: ValorDinero }} linea La línea como la da GET /devoluciones/venta/:pedidoId.
 * @param {ValorDinero} cantidad
 */
export function valorDeLoDevuelto(linea, cantidad) {
  if (aDecimal(cantidad || 0).lessThanOrEqualTo(0)) return new Decimal(0);
  const pagado = aDecimal(linea.precioUnitario)
    .times(aDecimal(linea.cantidad))
    .minus(aDecimal(linea.descuento));
  const despues = aDecimal(linea.devuelto).plus(aDecimal(cantidad));
  return parteAcumulada(pagado, despues, linea.cantidad).minus(
    parteAcumulada(pagado, linea.devuelto, linea.cantidad),
  );
}

/**
 * Cuánto se puede devolver todavía de una línea.
 * @param {{ cantidad: ValorDinero, devuelto: ValorDinero }} linea
 */
export function quedaPorDevolver(linea) {
  return Decimal.max(aDecimal(linea.cantidad).minus(aDecimal(linea.devuelto)), 0);
}

/**
 * Lo que se devuelve y cómo: el valor, lo que sale en efectivo del cajón y si una parte vuelve
 * en puntos (lo que pagó con puntos vuelve en puntos).
 * @param {{ total: ValorDinero, pagadoConPuntos: ValorDinero, devuelto: ValorDinero }} venta
 * @param {{ id: string, cantidad: ValorDinero, precioUnitario: ValorDinero,
 *   descuento: ValorDinero, devuelto: ValorDinero }[]} lineas
 * @param {Record<string, string>} cantidades Cuánto se devuelve de cada línea, por su id.
 */
export function cuentaDeLaDevolucion(venta, lineas, cantidades) {
  const valor = sumar(lineas.map((linea) => valorDeLoDevuelto(linea, cantidades[linea.id] ?? '0')));
  const despues = aDecimal(venta.devuelto).plus(valor);
  const enPuntos = parteAcumulada(venta.pagadoConPuntos, despues, venta.total).minus(
    parteAcumulada(venta.pagadoConPuntos, venta.devuelto, venta.total),
  );
  return { valor, efectivo: valor.minus(enPuntos), enPuntos };
}

/**
 * Lo que se devuelve, como lo pide POST /devoluciones: solo las líneas con cantidad.
 * @param {Record<string, string>} cantidades
 * @param {Record<string, boolean>} danados
 */
export function itemsParaDevolver(cantidades, danados) {
  return Object.entries(cantidades)
    .filter(([, cantidad]) => aDecimal(cantidad || 0).greaterThan(0))
    .map(([itemId, cantidad]) => ({ itemId, cantidad, danado: Boolean(danados[itemId]) }));
}

/**
 * El número de una devolución con seis cifras, como el de los recibos: 3 → "000003".
 * @param {number} numero
 */
export function numeroDeDevolucion(numero) {
  return String(numero).padStart(6, '0');
}

/**
 * Cómo queda la venta nueva de un cambio con el saldo a favor: cuánto del saldo se usa, cuánto
 * falta por cobrar y cuánto se le devuelve al cliente si el saldo es mayor que la venta.
 * @param {ValorDinero} total Total de la venta nueva.
 * @param {ValorDinero | null} saldo El saldo a favor (null o 0 si no hay).
 */
export function cuentaDelCambio(total, saldo) {
  const totalDecimal = aDecimal(total);
  const saldoDecimal = saldo ? aDecimal(saldo) : new Decimal(0);
  const aplicado = Decimal.min(saldoDecimal, totalDecimal);
  return {
    aplicado,
    porCobrar: totalDecimal.minus(aplicado),
    aDevolver: saldoDecimal.minus(aplicado),
  };
}

/**
 * El pago de la venta nueva que sale del saldo a favor. Es en efectivo, porque ese efectivo ya
 * salió del cajón con la devolución: así el arqueo cuadra. Lleva el número de la devolución.
 * @param {ValorDinero} aplicado Lo que se usa del saldo (ver cuentaDelCambio).
 * @param {number[]} numeros Números de las devoluciones que dejaron el saldo.
 */
export function pagoDelSaldo(aplicado, numeros) {
  const lista = numeros.map(numeroDeDevolucion);
  const referencia =
    lista.length === 1
      ? `Devolución No. ${lista[0]}`
      : `Devoluciones No. ${lista.slice(0, -1).join(', ')} y ${lista.at(-1)}`;
  return {
    metodo: /** @type {const} */ ('efectivo'),
    monto: aDecimal(aplicado).toFixed(2),
    // El servidor acepta hasta 100 letras en la referencia.
    referencia: referencia.slice(0, 100),
  };
}
