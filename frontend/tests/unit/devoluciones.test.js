// @ts-check
// Pruebas de las cuentas de una devolución en pantalla (SuperZenda): deben dar lo mismo que el
// servidor. Lo devuelto de una promoción, el reparto a pesos enteros que cuadra al devolver todo,
// lo que vuelve en puntos, el plazo de 30 días y el saldo a favor de un cambio.
import { describe, expect, it } from 'vitest';
import {
  cuentaDeLaDevolucion,
  cuentaDelCambio,
  dentroDelPlazoParaDevolver,
  itemsParaDevolver,
  pagoDelSaldo,
  quedaPorDevolver,
  valorDeLoDevuelto,
} from '../../app/utils/devoluciones.js';

/** Tres leches de $4.600 en un 3×2: pagó $9.200. */
const LECHE_3X2 = { cantidad: '3', precioUnitario: '4600', descuento: '4600', devuelto: '0' };

describe('lo que vale lo devuelto', () => {
  it('una leche del 3×2 vale dos tercios de su precio, y las tres suman lo que pagó', () => {
    const primera = valorDeLoDevuelto(LECHE_3X2, '1');
    const segunda = valorDeLoDevuelto({ ...LECHE_3X2, devuelto: '1' }, '1');
    const tercera = valorDeLoDevuelto({ ...LECHE_3X2, devuelto: '2' }, '1');

    expect([primera, segunda, tercera].map((valor) => valor.toFixed(0))).toEqual([
      '3067',
      '3066',
      '3067',
    ]);
    expect(primera.plus(segunda).plus(tercera).toFixed(0)).toBe('9200');
    expect(valorDeLoDevuelto(LECHE_3X2, '3').toFixed(0)).toBe('9200');
  });

  it('sin cantidad no vale nada, y lo que queda descuenta lo ya devuelto', () => {
    expect(valorDeLoDevuelto(LECHE_3X2, '0').toFixed(0)).toBe('0');
    expect(valorDeLoDevuelto(LECHE_3X2, '').toFixed(0)).toBe('0');
    expect(quedaPorDevolver({ cantidad: '3', devuelto: '1' }).toString()).toBe('2');
    expect(quedaPorDevolver({ cantidad: '1.25', devuelto: '1.25' }).isZero()).toBe(true);
  });

  it('lo que pagó con puntos vuelve en puntos; el resto sale en efectivo', () => {
    // Pagó $9.200: $4.600 con puntos y $4.600 en efectivo. Devuelve una leche ($3.067).
    const venta = { total: '9200', pagadoConPuntos: '4600', devuelto: '0' };
    const cuenta = cuentaDeLaDevolucion(venta, [{ id: 'i1', ...LECHE_3X2 }], { i1: '1' });

    expect(cuenta.valor.toFixed(0)).toBe('3067');
    expect(cuenta.enPuntos.toFixed(0)).toBe('1534');
    expect(cuenta.efectivo.toFixed(0)).toBe('1533');
  });

  it('solo se envían las líneas con cantidad, con si llegaron dañadas', () => {
    expect(itemsParaDevolver({ i1: '1', i2: '0', i3: '1.25' }, { i3: true })).toEqual([
      { itemId: 'i1', cantidad: '1', danado: false },
      { itemId: 'i3', cantidad: '1.25', danado: true },
    ]);
  });

  it('se puede devolver hasta 30 días después de la compra', () => {
    const ahora = new Date('2026-12-31T12:00:00.000Z');
    expect(dentroDelPlazoParaDevolver('2026-12-01T12:00:00.000Z', ahora)).toBe(true);
    expect(dentroDelPlazoParaDevolver('2026-12-01T11:59:00.000Z', ahora)).toBe(false);
  });
});

describe('el saldo a favor de un cambio', () => {
  it('si lo nuevo vale más, se usa todo el saldo y se cobra la diferencia', () => {
    const cuenta = cuentaDelCambio('5600', '3067');
    expect(cuenta.aplicado.toFixed(0)).toBe('3067');
    expect(cuenta.porCobrar.toFixed(0)).toBe('2533');
    expect(cuenta.aDevolver.toFixed(0)).toBe('0');
  });

  it('si lo nuevo vale menos, no se cobra nada y se devuelve lo que sobra', () => {
    const cuenta = cuentaDelCambio('2500', '3067');
    expect(cuenta.aplicado.toFixed(0)).toBe('2500');
    expect(cuenta.porCobrar.toFixed(0)).toBe('0');
    expect(cuenta.aDevolver.toFixed(0)).toBe('567');
  });

  it('sin saldo, todo es por cobrar', () => {
    expect(cuentaDelCambio('4200', null).porCobrar.toFixed(0)).toBe('4200');
  });

  it('el pago del saldo es en efectivo y lleva el número de la devolución', () => {
    expect(pagoDelSaldo('3067', [3])).toEqual({
      metodo: 'efectivo',
      monto: '3067.00',
      referencia: 'Devolución No. 000003',
    });
    expect(pagoDelSaldo('5000', [3, 4, 5]).referencia).toBe(
      'Devoluciones No. 000003, 000004 y 000005',
    );
  });
});
