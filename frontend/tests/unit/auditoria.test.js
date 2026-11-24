// @ts-check
// Pruebas del detalle de la auditoría: cada dato con su nombre legible y en una línea, también
// lo que se quitó en la caja de SuperZenda y quién lo autorizó.
import { describe, expect, it } from 'vitest';
import { lineasDeDetalle } from '../../app/utils/auditoria.js';
import { formatearPesos } from '../../app/utils/dinero.js';

describe('lineasDeDetalle', () => {
  it('cada dato con su nombre legible, y el dinero en pesos', () => {
    const lineas = lineasDeDetalle({ motivo: 'Cliente se arrepintió', precioNuevo: '4500' });
    expect(
      lineas.map((linea) => ({ ...linea, valor: linea.valor.replace(/\u00a0/g, ' ') })),
    ).toEqual([
      { nombre: 'Motivo', valor: 'Cliente se arrepintió' },
      { nombre: 'Precio ahora', valor: '$ 4.500' },
    ]);
  });

  it('lo quitado en la caja: quién autorizó y cada producto con su valor', () => {
    const lineas = lineasDeDetalle({
      autorizadoPor: { id: 'u1', nombre: 'Diana Cárdenas' },
      productos: [
        { nombre: 'Leche entera', cantidad: '2', valor: '8400.00' },
        { nombre: 'Tomate chonto', cantidad: '1.25', valor: '6000.00' },
      ],
      total: '14400.00',
    });

    // Intl separa el signo de pesos con un espacio que no se parte: se compara como espacio.
    const legibles = lineas.map((linea) => ({
      ...linea,
      valor: linea.valor.replace(/\u00a0/g, ' '),
    }));
    expect(legibles).toEqual([
      { nombre: 'Autorizó', valor: 'Diana Cárdenas' },
      {
        nombre: 'Productos',
        valor: '2 × Leche entera ($ 8.400) · 1,25 × Tomate chonto ($ 6.000)',
      },
      { nombre: 'Total', valor: '$ 14.400' },
    ]);
  });

  it('un sí o no se dice con palabras y lo desconocido o vacío no sale', () => {
    expect(lineasDeDetalle({ primeraVez: true, motivo: null, raro: { a: 1 } })).toEqual([
      { nombre: 'Primera vez', valor: 'Sí' },
    ]);
    expect(lineasDeDetalle(null)).toEqual([]);
  });

  it('un número de productos (precios en bloque) sigue siendo un número', () => {
    expect(lineasDeDetalle({ productos: 12 })).toEqual([{ nombre: 'Productos', valor: '12' }]);
  });
});

describe('lineasDeDetalle en la mercancía (SuperZenda)', () => {
  it('pago a proveedor: saldos en pesos y el método con su nombre', () => {
    expect(
      lineasDeDetalle({ proveedor: 'Lácteos', metodo: 'transferencia', saldoNuevo: '3600.00' }),
    ).toEqual([
      { nombre: 'Proveedor', valor: 'Lácteos' },
      { nombre: 'Método', valor: 'Transferencia' },
      { nombre: 'Queda debiendo', valor: formatearPesos('3600') },
    ]);
  });

  it('merma con su causa y compra con su forma de pago', () => {
    expect(lineasDeDetalle({ causa: 'vencido', formaPago: 'credito' })).toEqual([
      { nombre: 'Causa', valor: 'Vencido' },
      { nombre: 'Pago', valor: 'A crédito' },
    ]);
  });

  it('las diferencias de un conteo en una línea', () => {
    expect(
      lineasDeDetalle({
        diferencias: [
          { producto: 'Arroz', antes: '12', contado: '10', diferencia: '-2' },
          { producto: 'Aceite', antes: '5', contado: '6', diferencia: '1' },
        ],
      }),
    ).toEqual([{ nombre: 'Diferencias', valor: 'Arroz: 12 → 10 (−2) · Aceite: 5 → 6 (+1)' }]);
  });

  it('el cupo de fiado: sin cupo y en pesos', () => {
    expect(
      lineasDeDetalle({
        cliente: 'Rosa',
        cupoAnterior: null,
        cupoNuevo: '300000.00',
        saldo: '0.00',
      }),
    ).toEqual([
      { nombre: 'Cliente', valor: 'Rosa' },
      { nombre: 'Cupo antes', valor: 'Sin cupo' },
      { nombre: 'Cupo ahora', valor: formatearPesos('300000') },
      { nombre: 'Debe', valor: formatearPesos('0') },
    ]);
  });
});
