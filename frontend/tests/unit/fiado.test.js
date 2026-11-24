// @ts-check
// Pruebas de la lógica del fiado (utils/fiado.js): cuánto se fía en un cobro y si se puede,
// el monto de un abono y cómo va cada cuenta.
import { describe, expect, it } from 'vitest';
import { formatearPesos } from '../../app/utils/dinero.js';
import {
  estadoDeLaCuenta,
  montoFiado,
  problemaDelAbono,
  problemaDelFiado,
  usoDelCupo,
} from '../../app/utils/fiado.js';

const ROSA = {
  id: 'c1',
  nombre: 'Rosa Elena Pérez',
  tipoDocumento: 'cc',
  numeroDocumento: '43123456',
  telefono: null,
  cupoFiado: '300000.00',
  saldoFiado: '250000.00',
  disponible: '50000.00',
};
const pago = (/** @type {string} */ metodo, /** @type {string} */ monto) => ({ metodo, monto });

describe('el fiado en el cobro', () => {
  it('suma solo los pagos fiados', () => {
    expect(montoFiado([pago('efectivo', '10000'), pago('fiado', '20000')]).toString()).toBe(
      '20000',
    );
    expect(montoFiado([pago('fiado', '')]).toString()).toBe('0');
  });

  it('sin fiar, no hay nada que revisar', () => {
    expect(
      problemaDelFiado({ pagos: [pago('efectivo', '5000')], cliente: null, cuenta: null }),
    ).toBeNull();
  });

  it('pide el cliente y espera su cuenta', () => {
    const pagos = [pago('fiado', '30000')];
    expect(problemaDelFiado({ pagos, cliente: null, cuenta: null })).toBe(
      'Elige a quién se le fía',
    );
    expect(problemaDelFiado({ pagos, cliente: ROSA, cuenta: null })).toBeNull();
  });

  it('no deja pasar del cupo ni fiar a quien no tiene cupo', () => {
    expect(
      problemaDelFiado({ pagos: [pago('fiado', '50000')], cliente: ROSA, cuenta: ROSA }),
    ).toBeNull();
    expect(
      problemaDelFiado({ pagos: [pago('fiado', '50000.01')], cliente: ROSA, cuenta: ROSA }),
    ).toBe(`A Rosa Elena Pérez solo le quedan ${formatearPesos('50000')} de cupo.`);
    const sinCupo = { ...ROSA, cupoFiado: null, disponible: null };
    expect(
      problemaDelFiado({ pagos: [pago('fiado', '1000')], cliente: ROSA, cuenta: sinCupo }),
    ).toContain('no se le fía');
  });
});

describe('el abono', () => {
  it('debe ser más de cero y no más de lo que debe', () => {
    expect(problemaDelAbono('', '250000.00')).toBe('Escribe cuánto abona');
    expect(problemaDelAbono('0', '250000.00')).toBe('Escribe cuánto abona');
    expect(problemaDelAbono('250000', '250000.00')).toBeNull();
    expect(problemaDelAbono('250001', '250000.00')).toBe(
      `Es más de lo que debe (${formatearPesos('250000')})`,
    );
    expect(problemaDelAbono('1000', '0.00')).toBe('No debe nada');
  });
});

describe('cómo va la cuenta', () => {
  it('al día, con deuda, cupo agotado o sin cupo', () => {
    expect(estadoDeLaCuenta({ ...ROSA, saldoFiado: '0.00' }).etiqueta).toBe('Al día');
    expect(estadoDeLaCuenta(ROSA).etiqueta).toBe('Con deuda');
    expect(
      estadoDeLaCuenta({ ...ROSA, saldoFiado: '300000.00', disponible: '0.00' }).etiqueta,
    ).toBe('Cupo agotado');
    expect(
      estadoDeLaCuenta({ cupoFiado: null, saldoFiado: '5000.00', disponible: null }).etiqueta,
    ).toBe('Debe, sin cupo');
    expect(
      estadoDeLaCuenta({ cupoFiado: null, saldoFiado: '0.00', disponible: null }).etiqueta,
    ).toBe('Sin cupo');
  });

  it('cuánto del cupo se usó, de 0 a 100', () => {
    expect(usoDelCupo(ROSA)).toBe(83);
    expect(usoDelCupo({ cupoFiado: '100000.00', saldoFiado: '150000.00' })).toBe(100);
    expect(usoDelCupo({ cupoFiado: '0.00', saldoFiado: '0.00' })).toBe(100);
    expect(usoDelCupo({ cupoFiado: null, saldoFiado: '0.00' })).toBeNull();
  });
});
