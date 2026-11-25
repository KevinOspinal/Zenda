// El Code 128 de las etiquetas: si la tabla o el control fallan, el lector de la caja no lo lee.
import { describe, expect, it } from 'vitest';
import { PATRONES_CODE128, barrasCode128, valoresCode128 } from '../../app/utils/codigo128.js';

/** @param {string} patron */
const modulos = (patron) => [...patron].reduce((suma, ancho) => suma + Number(ancho), 0);

describe('código de barras Code 128', () => {
  it('la tabla tiene los 107 símbolos, distintos, de 11 módulos (13 la parada)', () => {
    expect(PATRONES_CODE128).toHaveLength(107);
    expect(new Set(PATRONES_CODE128).size).toBe(107);
    PATRONES_CODE128.slice(0, 106).forEach((patron) => expect(modulos(patron)).toBe(11));
    expect(modulos(/** @type {string} */ (PATRONES_CODE128[106]))).toBe(13);
  });

  it('usa el juego C para dígitos en cantidad par, con su control', () => {
    // Inicio C (105) + 12·1 + 34·2 = 185; 185 mod 103 = 82.
    expect(valoresCode128('1234')).toEqual([105, 12, 34, 82, 106]);
  });

  it('usa el juego B para letras o dígitos impares', () => {
    // Inicio B (104) + 33·1 ("A") + 34·2 ("B") = 205; 205 mod 103 = 102.
    expect(valoresCode128('AB')).toEqual([104, 33, 34, 102, 106]);
    expect(valoresCode128('123')[0]).toBe(104);
  });

  it('dígitos impares (5 o más): juego C y el último en B, más corto', () => {
    // 105 + 77·1 + 1·2 + 23·3 + 45·4 + 67·5 + 89·6 + 100·7 + 16·8 = 2130; 2130 mod 103 = 70.
    expect(valoresCode128('7701234567890')).toEqual([105, 77, 1, 23, 45, 67, 89, 100, 16, 70, 106]);
    const { barras, ancho } = barrasCode128('7701234567890');
    // Inicio + 6 pares + cambio + 1 dígito + control = 10 símbolos de 11, y la parada de 13.
    expect(ancho).toBe(10 * 11 + 13);
    expect(barras[0]).toEqual({ x: 0, ancho: 2 });
  });

  it('rechaza lo que no se puede codificar', () => {
    expect(() => valoresCode128('')).toThrow(RangeError);
    expect(() => valoresCode128('Ñame')).toThrow(RangeError);
  });
});
