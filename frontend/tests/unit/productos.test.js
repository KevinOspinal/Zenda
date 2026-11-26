// @ts-check
// Pruebas de los productos de supermercado (SuperZenda): unidades de venta, códigos de barras,
// ganancia sobre el costo, por agotarse y cómo se describe lo que cambia una importación.
import { describe, expect, it } from 'vitest';
import { nombreDelExcel, nombreDelInforme } from '../../app/utils/archivos.js';
import { digitoDeControlEan13 } from '../../app/utils/ean13.js';
import {
  codigosDelTexto,
  datosDeUnidad,
  describirCamposImportados,
  ejemploDeEtiqueta,
  esCodigoValido,
  esPluValido,
  estaPorAgotarse,
  formatearExistencias,
  gananciaDelProducto,
  precioConUnidad,
} from '../../app/utils/productos.js';

describe('unidades de venta', () => {
  it('lo que se pesa lleva su unidad en el precio y en las existencias', () => {
    expect(datosDeUnidad('kilogramo')).toMatchObject({ corta: 'kg', aGranel: true });
    // Una que no conoce se toma como por unidad.
    expect(datosDeUnidad('bulto')).toMatchObject({ corta: 'und', aGranel: false });
    expect(precioConUnidad('$ 3.200', 'kilogramo')).toBe('$ 3.200 / kg');
    expect(precioConUnidad('$ 5.600', 'unidad')).toBe('$ 5.600');
    expect(formatearExistencias('35.5', 'kilogramo')).toBe('35,5 kg');
    expect(formatearExistencias('12', 'unidad')).toBe('12 und');
  });
});

describe('códigos de barras y PLU', () => {
  it('separa los códigos escritos o escaneados, sin repetir', () => {
    expect(codigosDelTexto(' 7709990000016, 7709990000023;7709990000016 ')).toEqual([
      '7709990000016',
      '7709990000023',
    ]);
    expect(codigosDelTexto('   ')).toEqual([]);
  });

  it('valida los códigos y los PLU como el backend', () => {
    expect(esCodigoValido('7709990000016')).toBe(true);
    expect(esCodigoValido('INT-001')).toBe(true);
    expect(esCodigoValido('12')).toBe(false);
    expect(esCodigoValido('77099900 00016')).toBe(false);
    expect(esPluValido('42')).toBe(true);
    expect(esPluValido('1234567')).toBe(false);
    expect(esPluValido('4a')).toBe(false);
  });
});

describe('ganancia y existencias', () => {
  it('dice cuánto se gana en cada venta y qué porcentaje es del precio', () => {
    const ganancia = gananciaDelProducto('5600', '4350');

    expect(ganancia?.ganancia.toFixed(0)).toBe('1250');
    expect(ganancia?.porcentaje.toFixed(1)).toBe('22.3');
    expect(gananciaDelProducto('5600', null)).toBeNull();
    expect(gananciaDelProducto('0', '100')).toBeNull();
    // Si cuesta más de lo que se vende, pierde.
    expect(gananciaDelProducto('1000', '1200')?.ganancia.toFixed(0)).toBe('-200');
  });

  it('está por agotarse si controla inventario y llegó a su mínimo', () => {
    const producto = { controlaStock: true, stock: '10', stockMinimo: '10' };

    expect(estaPorAgotarse(producto)).toBe(true);
    expect(estaPorAgotarse({ ...producto, stock: '10.5' })).toBe(false);
    expect(estaPorAgotarse({ ...producto, stockMinimo: null })).toBe(false);
    expect(estaPorAgotarse({ ...producto, controlaStock: false })).toBe(false);
  });
});

describe('importación', () => {
  it('describe en una línea lo que cambia en un producto', () => {
    expect(describirCamposImportados(['precio'])).toBe('precio');
    expect(describirCamposImportados(['precio', 'costo', 'codigos'])).toBe(
      'precio, costo y códigos',
    );
  });

  it('el Excel lleva la fecha de Colombia en el nombre', () => {
    // 11 p. m. del 24 en Colombia ya es el 25 en UTC.
    expect(nombreDelExcel(new Date('2026-11-25T04:00:00Z'))).toBe('productos-2026-11-24.xlsx');
  });

  it('el informe en Excel se llama por su periodo, como en el backend', () => {
    expect(nombreDelInforme({ desde: '2026-10-01', hasta: '2026-10-31' })).toBe(
      'informe-2026-10-01-a-2026-10-31.xlsx',
    );
    expect(nombreDelInforme({ desde: '2026-11-26', hasta: '2026-11-26' })).toBe(
      'informe-2026-11-26.xlsx',
    );
  });
});

describe('etiquetas de la balanza', () => {
  it('calcula el dígito de control de un EAN-13', () => {
    // 4006381333931: el ejemplo clásico de EAN-13.
    expect(digitoDeControlEan13('400638133393')).toBe(1);
  });

  it('arma el ejemplo con los dígitos del PLU del negocio y siempre 13 dígitos', () => {
    for (const digitos of [4, 5, 6]) {
      const { prefijo, plu, gramos, control } = ejemploDeEtiqueta(digitos);
      const codigo = `${prefijo}${plu}${gramos}${control}`;
      expect(codigo).toMatch(/^2\d{12}$/);
      expect(plu).toHaveLength(digitos);
      expect(Number(control)).toBe(digitoDeControlEan13(codigo.slice(0, 12)));
    }
    expect(ejemploDeEtiqueta(5)).toMatchObject({ prefijo: '20', plu: '00012', gramos: '01250' });
  });
});
