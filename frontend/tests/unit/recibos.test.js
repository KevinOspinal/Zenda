// @ts-check
// Pruebas de los datos del recibo de venta: número, líneas, cambio y total pagado, y las
// medidas del papel en que se imprime.
import { describe, expect, it } from 'vitest';
import {
  PAPELES_DE_RECIBO,
  estiloDelPapel,
  hojaDelRecibo,
  lineasDelRecibo,
  numeroDeRecibo,
  pagosDelRecibo,
  papelDelRecibo,
  quienAtendio,
  totalPagadoDelRecibo,
} from '../../app/utils/recibos.js';

const PEDIDO = {
  total: '28000',
  propina: '2000',
  items: [
    {
      id: 'i1',
      cantidad: '2',
      precioUnitario: '12000',
      notas: 'Sin cebolla',
      producto: { nombre: 'IND Classic' },
      opciones: [{ grupo: 'Término de la carne', nombre: '3/4', precioExtra: '0' }],
    },
    { id: 'i2', cantidad: '1', precioUnitario: '4000', producto: { nombre: 'Gaseosa' } },
  ],
  pagos: [
    { id: 'p1', metodo: 'efectivo', monto: '20000', recibido: '50000' },
    { id: 'p2', metodo: 'tarjeta', monto: '10000', recibido: null },
  ],
};

describe('recibo de venta', () => {
  it('el número va con seis cifras', () => {
    expect(numeroDeRecibo(7)).toBe('000007');
    expect(numeroDeRecibo(123456)).toBe('123456');
  });

  it('cada línea vale cantidad por precio', () => {
    expect(
      lineasDelRecibo(PEDIDO).map((linea) => [linea.nombre, linea.valor.toFixed(0), linea.notas]),
    ).toEqual([
      ['IND Classic', '24000', 'Sin cebolla'],
      ['Gaseosa', '4000', null],
    ]);
  });

  it('cada línea trae el texto de sus opciones (vacío si no tiene)', () => {
    expect(lineasDelRecibo(PEDIDO).map((linea) => linea.opciones)).toEqual(['3/4', '']);
  });

  it('el cambio sale solo del efectivo, cuando el cliente entregó más', () => {
    expect(pagosDelRecibo(PEDIDO).map((pago) => pago.cambio?.toFixed(0) ?? null)).toEqual([
      '30000',
      null,
    ]);
  });

  it('el total pagado suma la propina voluntaria', () => {
    expect(totalPagadoDelRecibo(PEDIDO).toFixed(0)).toBe('30000');
  });
});

describe('papel del recibo', () => {
  it('el rollo de 80 mm, como en los supermercados, o el de 58 mm; si no se reconoce, 80', () => {
    expect(papelDelRecibo('80')).toBe(PAPELES_DE_RECIBO[80]);
    expect(papelDelRecibo('58')).toEqual({ ancho: 58, imprimible: 48, letra: 10 });
    expect(papelDelRecibo('110')).toBe(PAPELES_DE_RECIBO[80]);
  });

  it('el recibo ocupa todo el rollo y el texto queda centrado en lo que se imprime', () => {
    expect(estiloDelPapel('80')).toEqual({ width: '80mm', padding: '3mm 4mm', fontSize: '12px' });
    expect(estiloDelPapel('58')).toEqual({ width: '58mm', padding: '3mm 5mm', fontSize: '10px' });
  });

  it('la hoja mide el ancho del rollo y el largo del recibo, más el espacio para cortar', () => {
    // 576 px son 152,4 mm; con 8 mm para cortar, 161 mm (siempre hacia arriba).
    expect(hojaDelRecibo('80', 576)).toBe('@page { size: 80mm 161mm; margin: 0; }');
    expect(hojaDelRecibo('58', 96)).toBe('@page { size: 58mm 34mm; margin: 0; }');
  });
});

describe('quién atendió', () => {
  it('en una mesa, su mesero; en mostrador y domicilio, quien lo tomó en la caja', () => {
    const mesero = { nombre: 'Laura Pérez', rol: 'mesero' };
    expect(quienAtendio({ tipo: 'mesa', mesa: { id: 'm1', nombre: 'Mesa 4' }, mesero })).toBe(
      'Mesero: Laura Pérez',
    );
    expect(quienAtendio({ tipo: 'mostrador', mesa: null, mesero })).toBe('Atendió: Laura Pérez');
    expect(quienAtendio({ tipo: 'domicilio', mesa: null, mesero })).toBe('Atendió: Laura Pérez');
  });

  it('si no se sabe quién lo tomó, no se dice', () => {
    expect(quienAtendio({ tipo: 'mesa', mesero: null })).toBeNull();
    expect(quienAtendio({ tipo: 'mesa', mesero: { nombre: '  ' } })).toBeNull();
    expect(quienAtendio({ tipo: 'mesa' })).toBeNull();
  });
});
