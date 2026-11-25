// El EAN-13 de las etiquetas: si el control o los patrones fallan, el lector de la caja no lo lee.
import { describe, expect, it } from 'vitest';
import { barrasEan13, digitoDeControlEan13, esEan13Valido } from '../../app/utils/ean13.js';

describe('código de barras EAN-13', () => {
  it('calcula el dígito de control', () => {
    expect(digitoDeControlEan13('590123412345')).toBe(7);
    expect(digitoDeControlEan13('770778100923')).toBe(1);
  });

  it('solo acepta 13 dígitos con el control correcto', () => {
    expect(esEan13Valido('5901234123457')).toBe(true);
    expect(esEan13Valido('5901234123458')).toBe(false);
    expect(esEan13Valido('590123412345')).toBe(false);
    expect(esEan13Valido('00002')).toBe(false);
    expect(esEan13Valido(null)).toBe(false);
  });

  it('mide 95 módulos: 2 barras por dígito y 6 de guarda', () => {
    const { barras, ancho } = barrasEan13('5901234123457');
    expect(ancho).toBe(95);
    expect(barras).toHaveLength(12 * 2 + 6);
    expect(barras.filter((barra) => barra.guarda)).toHaveLength(6);
    expect(barras[0]).toEqual({ x: 0, ancho: 1, guarda: true });
    expect(barras.at(-1)).toEqual({ x: 94, ancho: 1, guarda: true });
  });

  it('el primer dígito decide la paridad de la izquierda', () => {
    // Con 0 adelante, los 6 de la izquierda van en el juego L: el 1 (0011001) empieza en el módulo 3.
    const { barras } = barrasEan13('0111111111117');
    expect(barras[2]).toEqual({ x: 3 + 2, ancho: 2, guarda: false });
  });

  it('rechaza un código inválido', () => {
    expect(() => barrasEan13('5901234123458')).toThrow(RangeError);
  });
});
