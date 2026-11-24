// @ts-check
// Pruebas del conteo de inventario (SuperZenda): escanear suma, lo que no controla inventario no
// entra, lo contado se revisa antes de enviarlo y el resumen de las diferencias.
import { describe, expect, it } from 'vitest';
import {
  agregarAlConteo,
  conteoListo,
  itemsDelConteoParaApi,
  problemaDeContado,
  resumenDelConteo,
} from '../../app/utils/conteo.js';

const LECHE = { id: 'p1', nombre: 'Leche', unidad: 'unidad', controlaStock: true };
const QUESO = { id: 'p2', nombre: 'Queso', unidad: 'kilogramo', controlaStock: true };

/** @param {any} resultado */
const lineasDe = (resultado) => {
  if ('error' in resultado) throw new Error(resultado.error);
  return resultado.lineas;
};

describe('agregarAlConteo', () => {
  it('cada escaneo suma uno; "12*" suma 12; lo que se pesa entra vacío', () => {
    let lineas = lineasDe(agregarAlConteo([], LECHE));
    lineas = lineasDe(agregarAlConteo(lineas, LECHE));
    lineas = lineasDe(agregarAlConteo(lineas, LECHE, '12'));
    lineas = lineasDe(agregarAlConteo(lineas, QUESO));
    expect(lineas).toEqual([
      expect.objectContaining({ productoId: 'p2', contado: '' }),
      expect.objectContaining({ productoId: 'p1', contado: '14' }),
    ]);
  });

  it('con una etiqueta de la balanza, suma el peso', () => {
    let lineas = lineasDe(agregarAlConteo([], QUESO, '0.5'));
    lineas = lineasDe(agregarAlConteo(lineas, QUESO, '0.25'));
    expect(lineas[0].contado).toBe('0.75');
  });

  it('lo que no controla inventario no se cuenta', () => {
    expect(agregarAlConteo([], { ...LECHE, controlaStock: false })).toEqual({
      error: 'Leche no controla inventario: no se cuenta.',
    });
  });
});

describe('revisar y enviar', () => {
  it('cero vale; vacío o con decimales en unidades, no', () => {
    expect(problemaDeContado({ contado: '0', unidad: 'unidad' })).toBeNull();
    expect(problemaDeContado({ contado: '', unidad: 'unidad' })).toMatch(/cuánto/);
    expect(problemaDeContado({ contado: '1,5', unidad: 'unidad' })).toMatch(/decimales/);
    expect(problemaDeContado({ contado: '1,5', unidad: 'kilogramo' })).toBeNull();
  });

  it('listo solo si todas las líneas están bien; al API va con punto decimal', () => {
    const lineas = [
      {
        productoId: 'p2',
        nombre: 'Queso',
        marca: null,
        unidad: /** @type {const} */ ('kilogramo'),
        contado: '2,50',
      },
    ];
    expect(conteoListo(lineas)).toBe(true);
    expect(conteoListo([{ ...lineas[0], contado: '' }])).toBe(false);
    expect(itemsDelConteoParaApi(lineas)).toEqual([{ productoId: 'p2', contado: '2.5' }]);
  });

  it('resumen: primero lo que más faltó', () => {
    const resumen = resumenDelConteo([
      { productoId: 'a', nombre: 'A', antes: '10', contado: '9', diferencia: '-1' },
      { productoId: 'b', nombre: 'B', antes: '5', contado: '5', diferencia: '0' },
      { productoId: 'c', nombre: 'C', antes: '3', contado: '5', diferencia: '2' },
      { productoId: 'd', nombre: 'D', antes: '8', contado: '4', diferencia: '-4' },
    ]);
    expect(resumen.conDiferencia.map((item) => item.productoId)).toEqual(['d', 'a', 'c']);
    expect(resumen).toMatchObject({ faltaron: 2, sobraron: 1, coincidieron: 1 });
  });
});
