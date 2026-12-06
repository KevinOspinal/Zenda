// @ts-check
// Pruebas de las compras a proveedores (SuperZenda): las líneas mientras se registra, sus cuentas
// (como en el backend), el precio sugerido, el vencimiento y las acciones del inventario.
import { describe, expect, it } from 'vitest';
import {
  agregarALaCompra,
  cambioDeCosto,
  compraLista,
  diasHasta,
  itemsDeCompraParaApi,
  precioSugerido,
  problemaDeCantidadComprada,
  problemaDelPagoAProveedor,
  subtotalDeCompra,
  sumarDiasA,
  totalDeCompra,
} from '../../app/utils/compras.js';
import { accionesDeInventario } from '../../app/utils/inventario.js';

const ARROZ = {
  id: 'p1',
  nombre: 'Arroz',
  unidad: 'unidad',
  precio: '5000',
  costo: '4000.00',
  controlaStock: true,
};
const TOMATE = {
  id: 'p2',
  nombre: 'Tomate',
  unidad: 'kilogramo',
  precio: '3200',
  costo: null,
  controlaStock: true,
};

/** @param {any} resultado */
const lineasDe = (resultado) => {
  if ('error' in resultado) throw new Error(resultado.error);
  return resultado.lineas;
};

describe('agregarALaCompra', () => {
  it('entra arriba con el último costo; lo que se pesa entra sin cantidad', () => {
    const lineas = lineasDe(agregarALaCompra(lineasDe(agregarALaCompra([], ARROZ)), TOMATE));
    expect(lineas.map((linea) => linea.nombre)).toEqual(['Tomate', 'Arroz']);
    expect(lineas[1]).toMatchObject({ cantidad: '1', costo: '4000', costoAnterior: '4000.00' });
    expect(lineas[0]).toMatchObject({ cantidad: '', costo: '' });
  });

  it('escanearlo otra vez le suma uno y lo sube', () => {
    let lineas = lineasDe(agregarALaCompra([], ARROZ));
    lineas = lineasDe(agregarALaCompra(lineas, TOMATE));
    lineas = lineasDe(agregarALaCompra(lineas, ARROZ));
    expect(lineas[0]).toMatchObject({ productoId: 'p1', cantidad: '2' });
    expect(lineas).toHaveLength(2);
  });
});

describe('cuentas de la compra', () => {
  it('cantidad × costo al centavo, a la par, y el total', () => {
    const lineas = [
      { ...lineasDe(agregarALaCompra([], TOMATE))[0], cantidad: '1,255', costo: '1000' },
      { ...lineasDe(agregarALaCompra([], ARROZ))[0], cantidad: '3' },
    ];
    expect(subtotalDeCompra(lineas[0])?.toFixed(2)).toBe('1255.00');
    expect(totalDeCompra(lineas).toFixed(2)).toBe('13255.00');
    expect(compraLista(lineas)).toBe(true);
    expect(itemsDeCompraParaApi(lineas)[0]).toEqual({
      productoId: 'p2',
      cantidad: '1.255',
      costoUnitario: '1000',
    });
  });

  it('no está lista con una línea incompleta o si vale $ 0', () => {
    const arroz = lineasDe(agregarALaCompra([], ARROZ))[0];
    expect(compraLista([{ ...arroz, cantidad: '' }])).toBe(false);
    expect(compraLista([{ ...arroz, costo: '0' }])).toBe(false);
    expect(compraLista([])).toBe(false);
  });

  it('lo que va por unidades no lleva decimales', () => {
    expect(problemaDeCantidadComprada({ cantidad: '1.5', unidad: 'unidad' })).toMatch(/decimales/);
    expect(problemaDeCantidadComprada({ cantidad: '1.5', unidad: 'kilogramo' })).toBeNull();
  });

  it('cómo cambió el costo', () => {
    expect(cambioDeCosto({ costo: '4200', costoAnterior: '4000.00' })).toBe('sube');
    expect(cambioDeCosto({ costo: '3900', costoAnterior: '4000.00' })).toBe('baja');
    expect(cambioDeCosto({ costo: '4000', costoAnterior: '4000.00' })).toBe('igual');
    expect(cambioDeCosto({ costo: '4000', costoAnterior: null })).toBe('nuevo');
    expect(cambioDeCosto({ costo: '0', costoAnterior: '4000.00' })).toBe('igual');
  });
});

describe('precio, vencimiento y pagos', () => {
  it('precio sugerido para un margen, redondeado hacia arriba a $ 50', () => {
    expect(precioSugerido('4000', 20)).toBe('5000');
    expect(precioSugerido('4100', 20)).toBe('5150');
    expect(precioSugerido('0', 20)).toBeNull();
    expect(precioSugerido('4000', 100)).toBeNull();
  });

  it('suma días a una fecha y cuenta los que faltan', () => {
    expect(sumarDiasA('2026-11-24', 30)).toBe('2026-12-24');
    expect(diasHasta('2026-12-24', '2026-11-24')).toBe(30);
    expect(diasHasta('2026-11-20', '2026-11-24')).toBe(-4);
  });

  it('un pago no pasa de lo que se debe', () => {
    expect(problemaDelPagoAProveedor('3600', '3600.00')).toBeNull();
    expect(problemaDelPagoAProveedor('3600.01', '3600.00')).toMatch(/más/);
    expect(problemaDelPagoAProveedor('0', '3600.00')).toMatch(/cuánto/);
  });
});

describe('accionesDeInventario', () => {
  it('en SuperZenda la compra va por Compras: el producto da merma y ajuste', () => {
    expect(accionesDeInventario('dueno', 'supermercado')).toEqual(['merma', 'ajuste']);
    expect(accionesDeInventario('supervisor', 'supermercado')).toEqual(['merma']);
  });

  it('en un restaurante van la compra, la merma y el ajuste; el cajero solo ve', () => {
    expect(accionesDeInventario('dueno', 'restaurante')).toEqual(['compra', 'merma', 'ajuste']);
    expect(accionesDeInventario('cajero', 'restaurante')).toEqual([]);
  });
});
