// Las etiquetas de la balanza leídas en la caja sin internet: deben dar lo mismo que el API.
import { describe, expect, it } from 'vitest';
import {
  cantidadDeLaEtiqueta,
  leerEtiquetaDeBalanza,
  normalizarPlu,
} from '../../app/utils/balanza.js';
import { digitoDeControlEan13 } from '../../app/utils/ean13.js';

const etiqueta = (/** @type {string} */ doce) => `${doce}${digitoDeControlEan13(doce)}`;

describe('etiquetas de la balanza', () => {
  it('lee el PLU y el peso con los dígitos del negocio', () => {
    // 2 + 0 + PLU 00042 + 01250 gramos.
    expect(leerEtiquetaDeBalanza(etiqueta('200004201250'), 5)).toEqual({
      plu: '00042',
      gramos: 1250,
    });
    expect(leerEtiquetaDeBalanza(etiqueta('200004201250'), 4)).toEqual({
      plu: '0042',
      gramos: 1250,
    });
  });

  it('no toma por etiqueta un código mal leído o que no empieza por 2', () => {
    expect(leerEtiquetaDeBalanza('2000042012500', 5)).toBeNull();
    expect(leerEtiquetaDeBalanza(etiqueta('770004201250'), 5)).toBeNull();
  });

  it('el PLU se guarda sin ceros a la izquierda', () => {
    expect(normalizarPlu('00042')).toBe('42');
    expect(normalizarPlu('0')).toBe('0');
  });

  it('la cantidad va en la unidad del producto', () => {
    expect(cantidadDeLaEtiqueta(1250, 'kilogramo')).toBe('1.250');
    expect(cantidadDeLaEtiqueta(1250, 'gramo')).toBe('1250.000');
    expect(cantidadDeLaEtiqueta(907, 'libra')).toBe('2.000');
    expect(cantidadDeLaEtiqueta(1250, 'unidad')).toBeNull();
    expect(cantidadDeLaEtiqueta(0, 'kilogramo')).toBeNull();
  });
});
