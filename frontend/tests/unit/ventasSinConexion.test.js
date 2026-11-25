// Las cuentas de las ventas hechas sin internet: el cambio y los pagos con el total de hoy.
import { describe, expect, it } from 'vitest';
import {
  cambioDeLosPagos,
  codigoDeLaVenta,
  encabezadoDelRecibo,
  pagosConElTotalNuevo,
} from '../../app/utils/ventasSinConexion.js';

describe('ventas sin conexión', () => {
  it('el cambio es lo recibido en efectivo menos lo cobrado', () => {
    expect(
      cambioDeLosPagos([
        { metodo: 'efectivo', monto: '17200', recibido: '20000' },
        { metodo: 'tarjeta', monto: '5000' },
      ]),
    ).toBe('2800.00');
    expect(cambioDeLosPagos([{ metodo: 'tarjeta', monto: '5000' }])).toBe('0.00');
  });

  it('si el total cambió, la diferencia va al pago en efectivo', () => {
    const pagos = [
      { metodo: 'tarjeta', monto: '5000' },
      { metodo: 'efectivo', monto: '12200', recibido: '20000' },
    ];
    expect(pagosConElTotalNuevo(pagos, '17800')).toEqual([
      { metodo: 'tarjeta', monto: '5000' },
      { metodo: 'efectivo', monto: '12800', recibido: '20000' },
    ]);
    // Si lo recibido ya no alcanza, se quita (el cambio ya se dio).
    expect(pagosConElTotalNuevo(pagos, '40000')?.[1]).toEqual({
      metodo: 'efectivo',
      monto: '35000',
    });
  });

  it('sin efectivo, ajusta el primero; si quedaría en cero, no se puede', () => {
    expect(pagosConElTotalNuevo([{ metodo: 'tarjeta', monto: '5000' }], '4800')).toEqual([
      { metodo: 'tarjeta', monto: '4800' },
    ]);
    expect(pagosConElTotalNuevo([{ metodo: 'tarjeta', monto: '5000' }], '0')).toBeNull();
    const iguales = [{ metodo: 'tarjeta', monto: '5000' }];
    expect(pagosConElTotalNuevo(iguales, '5000')).toBe(iguales);
  });

  it('el código de una venta guardada son las 8 primeras letras de su uuid', () => {
    expect(codigoDeLaVenta('3f9ac21b-77de-4000-8000-000000000001')).toBe('3F9A-C21B');
  });

  it('el encabezado del recibo toma solo los datos del negocio que van en el papel', () => {
    expect(
      encabezadoDelRecibo({
        nombre: 'Súper La 80',
        nit: '900555777',
        direccion: 'Calle 80 # 20-10',
        llaveBreB: '@la80',
        regimenImpuesto: 'no_responsable',
      }),
    ).toEqual({
      nombre: 'Súper La 80',
      nit: '900555777',
      ciudad: null,
      direccion: 'Calle 80 # 20-10',
      telefono: null,
      pieRecibo: null,
    });
  });
});
