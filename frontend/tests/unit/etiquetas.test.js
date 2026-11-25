// Lo que dicen las etiquetas de góndola: el precio con la promoción de hoy, el precio por
// medida para comparar tamaños y cuántas copias salen.
import { describe, expect, it } from 'vitest';
import { formatearPesos } from '../../app/utils/dinero.js';
import {
  MAXIMO_COPIAS,
  contenidoDelNombre,
  datosDeLaEtiqueta,
  etiquetasParaImprimir,
  fechaDeLaEtiqueta,
  precioPorMedida,
} from '../../app/utils/etiquetas.js';

const arroz = {
  id: 'arroz',
  nombre: 'Arroz blanco 1 kg',
  marca: 'Diana',
  precio: '5600',
  unidad: 'unidad',
  codigos: ['7701234567890'],
  plu: null,
};

/** @param {object} datos */
const promocion = (datos) => ({
  id: 'p1',
  productoId: 'arroz',
  nombre: 'Semana del arroz',
  porcentaje: null,
  lleve: null,
  pague: null,
  cantidadMinima: null,
  precioPromocion: null,
  ...datos,
});

describe('contenido según el nombre', () => {
  it('lee kilos, gramos, litros y paquetes', () => {
    expect(contenidoDelNombre('Arroz blanco 1 kg')?.cantidad.toString()).toBe('1000');
    expect(contenidoDelNombre('Café 500 g')?.base).toBe('gramo');
    expect(contenidoDelNombre('Gaseosa 1,5 L')?.cantidad.toString()).toBe('1500');
    expect(contenidoDelNombre('Leche six pack 6 x 1 L')?.cantidad.toString()).toBe('6000');
  });

  it('sin medida no inventa nada', () => {
    expect(contenidoDelNombre('Escoba plástica')).toBeNull();
  });
});

describe('precio por medida', () => {
  it('divide el precio entre el contenido', () => {
    expect(precioPorMedida(arroz)).toBe('$\u00a05,60 el gramo');
  });

  it('no aplica a lo que se vende por peso', () => {
    expect(precioPorMedida({ ...arroz, unidad: 'kilogramo' })).toBeNull();
  });
});

describe('datos de la etiqueta', () => {
  it('sin promoción: el precio normal y el código de barras', () => {
    const datos = datosDeLaEtiqueta(arroz);
    expect(datos.precio).toBe(formatearPesos('5600'));
    expect(datos.antes).toBeNull();
    expect(datos.promocion).toBeNull();
    expect(datos.codigo).toBe('7701234567890');
    expect(datos.esPlu).toBe(false);
  });

  it('con descuento: el precio rebajado a pesos y el de antes', () => {
    // 15 % de 5.600 = 840 → 4.760.
    const datos = datosDeLaEtiqueta(arroz, promocion({ tipo: 'descuento', porcentaje: '15' }));
    expect(datos.precio).toBe(formatearPesos('4760'));
    expect(datos.antes).toBe(formatearPesos('5600'));
    expect(datos.ahorro).toBe(formatearPesos('840'));
    expect(datos.promocion?.texto).toBe('15 % menos');
    expect(datos.precioPorMedida).toBe('$\u00a04,76 el gramo');
  });

  it('lleve y pague: el precio normal con la promoción escrita', () => {
    const datos = datosDeLaEtiqueta(arroz, promocion({ tipo: 'lleve_pague', lleve: 3, pague: 2 }));
    expect(datos.precio).toBe(formatearPesos('5600'));
    expect(datos.antes).toBeNull();
    expect(datos.promocion?.texto).toBe('Lleve 3 pague 2');
  });

  it('lo que se pesa: precio por kilo y el PLU para la balanza', () => {
    const datos = datosDeLaEtiqueta({
      id: 'tomate',
      nombre: 'Tomate chonto',
      precio: '4200',
      unidad: 'kilogramo',
      codigos: [],
      plu: '4011',
    });
    expect(datos.porUnidad).toBe('/ kg');
    expect(datos.codigo).toBe('4011');
    expect(datos.esPlu).toBe(true);
    expect(datos.precioPorMedida).toBeNull();
  });
});

describe('etiquetas para imprimir', () => {
  it('repite cada producto según sus copias, con tope', () => {
    const datos = datosDeLaEtiqueta(arroz);
    expect(etiquetasParaImprimir([{ datos, copias: 3 }])).toHaveLength(3);
    expect(etiquetasParaImprimir([{ datos, copias: 500 }])).toHaveLength(MAXIMO_COPIAS);
    expect(etiquetasParaImprimir([{ datos, copias: -1 }])).toHaveLength(0);
  });
});

describe('fecha de la etiqueta', () => {
  it('día, mes y año', () => {
    expect(fechaDeLaEtiqueta(new Date(2026, 10, 24))).toBe('24/11/2026');
  });
});
