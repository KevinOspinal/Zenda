// @ts-check
// Pruebas de la venta de la caja rápida (SuperZenda): la entrada con multiplicador, las
// líneas, el total (igual al del backend) y la venta guardada en el dispositivo.
import { describe, expect, it } from 'vitest';
import {
  MAXIMO_LINEAS,
  actualizarPrecios,
  agregarALaVenta,
  articulosDeVenta,
  cambiarCantidadDeLinea,
  itemsParaApi,
  leerEntrada,
  problemaDeCantidad,
  sonLineasValidas,
  subtotalDeLinea,
  textoDeArticulos,
  totalDeVenta,
} from '../../app/utils/ventaRapida.js';

const LECHE = {
  id: 'leche',
  nombre: 'Leche entera 1 L',
  marca: 'Alpina',
  precio: '4200',
  unidad: 'unidad',
};
const TOMATE = {
  id: 'tomate',
  nombre: 'Tomate chonto',
  marca: null,
  precio: '4800',
  unidad: 'kilogramo',
};

/**
 * Agrega y devuelve la lista, o falla la prueba si hubo error.
 * @param {any[]} lineas
 * @param {any} producto
 * @param {{ cantidad: string, pesado?: boolean, idNuevo?: string }} datos
 */
function agregar(
  lineas,
  producto,
  { cantidad, pesado = false, idNuevo = `l${lineas.length + 1}` },
) {
  const resultado = agregarALaVenta(lineas, producto, { cantidad, pesado, idNuevo });
  if ('error' in resultado) throw new Error(resultado.error);
  return resultado.lineas;
}

describe('leerEntrada', () => {
  it('un código solo, sin cantidad', () => {
    expect(leerEntrada(' 7702001042106 ')).toEqual({ cantidad: null, codigo: '7702001042106' });
  });

  it('"3*" antes del código multiplica la cantidad', () => {
    expect(leerEntrada('3*7702001042106')).toEqual({ cantidad: '3', codigo: '7702001042106' });
    expect(leerEntrada('12 x 4011')).toEqual({ cantidad: '12', codigo: '4011' });
  });

  it('el peso escrito a mano lleva coma o punto decimal', () => {
    expect(leerEntrada('1,25*4011')).toEqual({ cantidad: '1.25', codigo: '4011' });
    expect(leerEntrada('0.5*4011')).toEqual({ cantidad: '0.5', codigo: '4011' });
  });

  it('"3*" sin código deja la cantidad lista para el siguiente escaneo', () => {
    expect(leerEntrada('3*')).toEqual({ cantidad: '3', codigo: '' });
  });

  it('una cantidad que no tiene sentido no se lee', () => {
    expect(leerEntrada('0*4011')).toBeNull();
    expect(leerEntrada('abc*4011')).toBeNull();
    expect(leerEntrada('*4011')).toBeNull();
  });
});

describe('problemaDeCantidad', () => {
  it('lo que se vende por unidades va sin decimales y con máximo 999', () => {
    expect(problemaDeCantidad('3', 'unidad')).toBeNull();
    expect(problemaDeCantidad('1.5', 'unidad')).toMatch(/sin decimales/);
    expect(problemaDeCantidad('1000', 'unidad')).toMatch(/999/);
  });

  it('lo que se pesa admite hasta 3 decimales', () => {
    expect(problemaDeCantidad('1.250', 'kilogramo')).toBeNull();
    expect(problemaDeCantidad('1.2505', 'kilogramo')).toMatch(/no es válida/);
    expect(problemaDeCantidad('0', 'kilogramo')).toMatch(/no es válida/);
  });
});

describe('agregarALaVenta', () => {
  it('el mismo producto por unidades se suma a su línea', () => {
    let lineas = agregar([], LECHE, { cantidad: '1' });
    lineas = agregar(lineas, LECHE, { cantidad: '2' });

    expect(lineas).toHaveLength(1);
    expect(lineas[0].cantidad).toBe('3');
  });

  it('lo pesado va siempre en una línea nueva', () => {
    let lineas = agregar([], TOMATE, { cantidad: '1.250', pesado: true });
    lineas = agregar(lineas, TOMATE, { cantidad: '0.800', pesado: true });

    expect(lineas.map((linea) => linea.cantidad)).toEqual(['1.25', '0.8']);
  });

  it('no cambia la lista que recibe y dice qué línea cambió', () => {
    const lineas = agregar([], LECHE, { cantidad: '1', idNuevo: 'a' });
    const resultado = agregarALaVenta(lineas, LECHE, {
      cantidad: '1',
      pesado: false,
      idNuevo: 'b',
    });

    expect(lineas[0].cantidad).toBe('1');
    expect(resultado).toMatchObject({ lineaId: 'a' });
  });

  it('no deja pasar de 999 unidades sumando', () => {
    const lineas = agregar([], LECHE, { cantidad: '999' });
    expect(agregarALaVenta(lineas, LECHE, { cantidad: '1', pesado: false, idNuevo: 'x' })).toEqual({
      error: expect.stringMatching(/999/),
    });
  });

  it(`una venta lleva máximo ${MAXIMO_LINEAS} líneas`, () => {
    const llena = Array.from({ length: MAXIMO_LINEAS }, (_, indice) => ({
      ...TOMATE,
      id: `t${indice}`,
      productoId: 'tomate',
      cantidad: '1',
      unidad: /** @type {const} */ ('kilogramo'),
      pesado: true,
    }));
    expect(agregarALaVenta(llena, LECHE, { cantidad: '1', pesado: false, idNuevo: 'x' })).toEqual({
      error: expect.stringMatching(/300/),
    });
  });
});

describe('total de la venta', () => {
  it('cada línea se redondea a 2 decimales a la par y el total es su suma', () => {
    // 0,333 kg × $ 1.234,5 = 411,0885 → 411,09; 2 × 4.200 = 8.400.
    const lineas = [
      { precio: '1234.5', cantidad: '0.333' },
      { precio: '4200', cantidad: '2' },
    ];
    expect(subtotalDeLinea(lineas[0]).toFixed(2)).toBe('411.09');
    expect(totalDeVenta(lineas).toFixed(2)).toBe('8811.09');
  });

  it('el redondeo es a la par, como el de la DIAN: ,125 baja y ,135 sube', () => {
    expect(subtotalDeLinea({ precio: '0.125', cantidad: '1' }).toFixed(2)).toBe('0.12');
    expect(subtotalDeLinea({ precio: '0.135', cantidad: '1' }).toFixed(2)).toBe('0.14');
  });

  it('cuenta los artículos: las unidades y una por cada línea pesada', () => {
    let lineas = agregar([], LECHE, { cantidad: '3' });
    lineas = agregar(lineas, TOMATE, { cantidad: '1.250', pesado: true });
    expect(articulosDeVenta(lineas)).toBe(4);
  });

  it('dice "1 artículo" en singular y el resto en plural', () => {
    expect(textoDeArticulos(1)).toBe('1 artículo');
    expect(textoDeArticulos(4)).toBe('4 artículos');
  });
});

describe('cambiarCantidadDeLinea', () => {
  it('cambia la cantidad y revisa que sea válida', () => {
    const lineas = agregar([], LECHE, { cantidad: '3', idNuevo: 'a' });

    const bajada = cambiarCantidadDeLinea(lineas, 'a', '2');
    expect('lineas' in bajada && bajada.lineas[0].cantidad).toBe('2');
    expect(cambiarCantidadDeLinea(lineas, 'a', '1.5')).toEqual({ error: expect.any(String) });
    expect(cambiarCantidadDeLinea(lineas, 'otra', '1')).toEqual({ error: expect.any(String) });
  });
});

describe('actualizarPrecios', () => {
  it('pone los precios nuevos y avisa una vez por producto', () => {
    let lineas = agregar([], TOMATE, { cantidad: '1', pesado: true });
    lineas = agregar(lineas, TOMATE, { cantidad: '2', pesado: true });
    lineas = agregar(lineas, LECHE, { cantidad: '1' });

    const { lineas: nuevas, cambiaron } = actualizarPrecios(lineas, [
      { ...TOMATE, precio: '5200' },
      LECHE,
    ]);

    expect(nuevas.map((linea) => linea.precio)).toEqual(['5200', '5200', '4200']);
    expect(cambiaron).toEqual([{ nombre: 'Tomate chonto', antes: '4800', ahora: '5200' }]);
  });
});

describe('itemsParaApi y sonLineasValidas', () => {
  it('manda solo el producto y la cantidad de cada línea', () => {
    const lineas = agregar([], LECHE, { cantidad: '2' });
    expect(itemsParaApi(lineas)).toEqual([{ productoId: 'leche', cantidad: '2' }]);
  });

  it('acepta una venta guardada bien y descarta una dañada', () => {
    expect(sonLineasValidas(agregar([], LECHE, { cantidad: '2' }))).toBe(true);
    expect(sonLineasValidas([])).toBe(true);
    expect(sonLineasValidas('[{')).toBe(false);
    expect(sonLineasValidas([{ id: 'a', productoId: 'x', nombre: 'X', precio: 1 }])).toBe(false);
    expect(
      sonLineasValidas([{ ...agregar([], LECHE, { cantidad: '2' })[0], cantidad: '1.5' }]),
    ).toBe(false);
  });
});
