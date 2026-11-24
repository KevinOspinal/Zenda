// @ts-check
// Pruebas de la lógica de los puntos por compra (utils/puntos.js): cuánto se paga con puntos y si
// alcanzan, cuántos gana con una compra y cómo quedan los pagos al pagar con sus puntos.
import { describe, expect, it } from 'vitest';
import { formatearPesos } from '../../app/utils/dinero.js';
import {
  formatearPuntos,
  montoConPuntos,
  pagosConPuntos,
  problemaDePuntos,
  puntosQueGana,
} from '../../app/utils/puntos.js';

const ROSA = {
  id: 'c1',
  nombre: 'Rosa Elena Pérez',
  tipoDocumento: 'cc',
  numeroDocumento: '43123456',
  telefono: null,
  puntos: 1250,
  valorEnPesos: '12500.00',
};
const pago = (/** @type {string} */ metodo, /** @type {string} */ monto) => ({ metodo, monto });

describe('pagar con puntos', () => {
  it('suma solo lo pagado con puntos', () => {
    expect(montoConPuntos([pago('efectivo', '10000'), pago('puntos', '2500')]).toString()).toBe(
      '2500',
    );
    expect(montoConPuntos([pago('puntos', '')]).toString()).toBe('0');
  });

  it('pide el cliente, espera sus puntos y no deja pasar de lo que valen', () => {
    const pagos = [pago('puntos', '12500')];
    expect(problemaDePuntos({ pagos, cliente: null, cuenta: null })).toBe(
      'Elige al cliente que paga con sus puntos',
    );
    expect(problemaDePuntos({ pagos, cliente: ROSA, cuenta: null })).toBeNull();
    expect(problemaDePuntos({ pagos, cliente: ROSA, cuenta: ROSA })).toBeNull();
    expect(
      problemaDePuntos({ pagos: [pago('puntos', '12510')], cliente: ROSA, cuenta: ROSA }),
    ).toBe(`Rosa Elena Pérez tiene 1.250 puntos: alcanzan para ${formatearPesos('12500')}.`);
    expect(
      problemaDePuntos({ pagos: [pago('efectivo', '5000')], cliente: null, cuenta: null }),
    ).toBeNull();
  });

  it('usa los que alcancen y deja el resto en efectivo', () => {
    expect(
      pagosConPuntos('20000', '12500.00')?.map(({ metodo, monto }) => [metodo, monto]),
    ).toEqual([
      ['puntos', '12500'],
      ['efectivo', '7500'],
    ]);
    expect(pagosConPuntos('8000', '12500.00')?.map(({ metodo, monto }) => [metodo, monto])).toEqual(
      [['puntos', '8000']],
    );
    expect(pagosConPuntos('8000', '0.00')).toBeNull();
    expect(pagosConPuntos('8000', null)).toBeNull();
  });
});

describe('ganar puntos', () => {
  it('por lo pagado con dinero, hacia abajo', () => {
    expect(puntosQueGana('9900', '1000.00')).toBe(9);
    expect(puntosQueGana('11200', '1000.00')).toBe(11);
    expect(puntosQueGana('500', '1000.00')).toBe(0);
    expect(puntosQueGana('50000', null)).toBe(0);
  });

  it('se escriben con miles y en singular o plural', () => {
    expect(formatearPuntos(1250)).toBe('1.250 puntos');
    expect(formatearPuntos(1)).toBe('1 punto');
  });
});
