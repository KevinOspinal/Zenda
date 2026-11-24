// @ts-check
// Pruebas de las reglas de la importación de productos y del cambio de precios en bloque, sin
// la base: cómo se leen los pesos, cómo se redondean los precios y qué se hace con cada fila.
import { describe, expect, it } from 'vitest';
import { normalizarPesos, planearImportacion } from '../src/modules/menu/importacionDeProductos.js';
import { precioNuevo } from '../src/modules/menu/preciosEnBloque.js';

describe('pesos escritos en el Excel', () => {
  it('entiende los formatos de Colombia', () => {
    expect(normalizarPesos('5600')).toBe('5600');
    expect(normalizarPesos('$ 5.600')).toBe('5600');
    expect(normalizarPesos('1.250.000')).toBe('1250000');
    expect(normalizarPesos('5.600,50')).toBe('5600.50');
    expect(normalizarPesos('5600,5')).toBe('5600.5');
    // Un número de Excel con decimales de más queda en centavos.
    expect(normalizarPesos('4600.499999999')).toBe('4600.5');
    // Lo ambiguo se deja igual, para que la validación lo rechace.
    expect(normalizarPesos('5.60')).toBe('5.60');
  });
});

describe('precio nuevo en un cambio en bloque', () => {
  it('sube o baja por porcentaje o por valor y redondea al múltiplo más cercano', () => {
    const regla = (/** @type {'porcentaje' | 'valor'} */ forma, cambio, redondeo = 1) => ({
      forma,
      cambio,
      redondeo,
    });

    expect(precioNuevo('3200', regla('porcentaje', '10', 100)).toFixed(0)).toBe('3500');
    // La mitad sube: 5.650 con redondeo de 100 queda en 5.700.
    expect(precioNuevo('5000', regla('porcentaje', '13', 100)).toFixed(0)).toBe('5700');
    expect(precioNuevo('2900', regla('valor', '-250', 50)).toFixed(0)).toBe('2650');
    expect(precioNuevo('4999', regla('porcentaje', '-5')).toFixed(2)).toBe('4749.00');
    expect(precioNuevo('1000', regla('valor', '-1000')).toFixed(0)).toBe('0');
  });
});

describe('plan de la importación', () => {
  const existentes = [
    {
      id: 'p1',
      nombre: 'Arroz blanco 1 kg',
      categoriaId: 'c1',
      plu: null,
      marca: 'Roa',
      unidad: /** @type {const} */ ('unidad'),
      costo: '4300',
      precio: '5600',
      controlaStock: true,
      stockMinimo: null,
      activo: true,
      codigos: ['7700000000017'],
    },
    {
      id: 'p2',
      nombre: 'Banano',
      categoriaId: 'c2',
      plu: '42',
      marca: null,
      unidad: /** @type {const} */ ('kilogramo'),
      costo: null,
      precio: '3200',
      controlaStock: true,
      stockMinimo: null,
      activo: true,
      codigos: [],
    },
    ...['Gaseosa', 'Gaseosa'].map((nombre, indice) => ({
      ...existentesBase(),
      id: `g${indice}`,
      nombre,
    })),
  ];
  const categorias = [
    { id: 'c1', nombre: 'Granos' },
    { id: 'c2', nombre: 'Fruver' },
  ];

  /**
   * @param {number} numero
   * @param {Record<string, string | null>} valores
   */
  const fila = (numero, valores) => ({ numero, valores });

  it('reconoce los productos por código, por PLU o por nombre, y deja igual las celdas vacías', () => {
    const plan = planearImportacion(
      [
        fila(2, { codigos: '7700000000017', precio: '5900', costo: null }),
        fila(3, { plu: '0042', nombre: null, precio: '3200' }),
        fila(4, { nombre: 'ARROZ BLANCO 1 KG', marca: 'Diana', codigos: '7700000000024' }),
      ],
      existentes,
      categorias,
    );

    expect(plan.errores).toEqual([{ fila: 4, mensaje: 'Este producto ya está en la fila 2' }]);
    expect(plan.actualizados).toEqual([
      {
        fila: 2,
        productoId: 'p1',
        nombre: 'Arroz blanco 1 kg',
        cambios: { precio: '5900' },
        codigosNuevos: [],
        precioAnterior: '5600.00',
      },
    ]);
    expect(plan.sinCambios).toBe(1);
  });

  it('crea los nuevos con sus categorías y reporta lo que no cuadra', () => {
    const plan = planearImportacion(
      [
        fila(2, { nombre: 'Panela', categoria: 'endulzantes', precio: '3200', stock: '12' }),
        fila(3, { nombre: 'Azúcar', categoria: 'Endulzantes', precio: '4900', unidad: 'Kg' }),
        fila(4, { nombre: 'Café', categoria: 'granos', precio: '0' }),
        fila(5, { codigos: '7700000000017', plu: '42', precio: '1' }),
        fila(6, { nombre: 'Gaseosa', precio: '2500' }),
        fila(7, { nombre: 'Panela', categoria: 'Otra', precio: '1000' }),
        fila(8, { nombre: 'Sal', categoria: 'Granos', precio: '2300', unidad: 'bulto' }),
      ],
      existentes,
      categorias,
    );

    expect(plan.categoriasNuevas).toEqual(['endulzantes']);
    expect(plan.nuevos.map((nuevo) => [nuevo.nombre, nuevo.categoria, nuevo.unidad])).toEqual([
      ['Panela', 'endulzantes', 'unidad'],
      ['Azúcar', 'endulzantes', 'kilogramo'],
    ]);
    expect(plan.nuevos[0]).toMatchObject({ stock: '12', controlaStock: true, activo: true });
    expect(plan.errores).toEqual([
      { fila: 4, mensaje: 'Precio: debe ser mayor que cero' },
      { fila: 5, mensaje: 'El PLU 42 ya es de "Banano"' },
      {
        fila: 6,
        mensaje: 'Hay dos productos llamados "Gaseosa": escribe su código de barras o su PLU',
      },
      { fila: 7, mensaje: 'Este producto ya está en la fila 2' },
      { fila: 8, mensaje: 'Unidad: escriba Unidad, Kilogramo, Gramo, Libra o Litro' },
    ]);
  });

  it('no deja un código repetido en el archivo ni códigos de dos productos en una fila', () => {
    const plan = planearImportacion(
      [
        fila(2, {
          codigos: '7700000000031',
          nombre: 'Lenteja',
          categoria: 'Granos',
          precio: '4200',
        }),
        fila(3, {
          codigos: '7700000000031',
          nombre: 'Garbanzo',
          categoria: 'Granos',
          precio: '5000',
        }),
        fila(4, { codigos: '7700000000017, 7700000000048', precio: '1' }),
      ],
      [
        ...existentes,
        { ...existentesBase(), id: 'p9', nombre: 'Maíz', codigos: ['7700000000048'] },
      ],
      categorias,
    );

    expect(plan.errores).toEqual([
      { fila: 3, mensaje: 'El código 7700000000031 ya está en la fila 2' },
      {
        fila: 4,
        mensaje: 'Sus códigos de barras son de productos distintos: "Arroz blanco 1 kg" y "Maíz"',
      },
    ]);
  });
});

/** Un producto existente cualquiera de la categoría Granos. */
function existentesBase() {
  return {
    id: 'x',
    nombre: 'x',
    categoriaId: 'c1',
    plu: null,
    marca: null,
    unidad: /** @type {const} */ ('unidad'),
    costo: null,
    precio: '1000',
    controlaStock: true,
    stockMinimo: null,
    activo: true,
    codigos: /** @type {string[]} */ ([]),
  };
}
