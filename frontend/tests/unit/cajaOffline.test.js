// El catálogo y las ventas guardadas en el equipo para vender sin internet (S7), con una
// IndexedDB simulada.
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { baseLocal } from '../../app/offline/base.js';
import {
  buscarEnCatalogo,
  guardarCatalogo,
  guardarDato,
  leerDato,
} from '../../app/offline/catalogo.js';
import {
  actualizarVentaSinEnviar,
  guardarVentaSinEnviar,
  quitarVentaSinEnviar,
  ventasSinEnviar,
} from '../../app/offline/ventas.js';
import { digitoDeControlEan13 } from '../../app/utils/ean13.js';

const NEGOCIO = 'n1';
const OTRO = 'n2';
const arroz = {
  id: 'arroz',
  nombre: 'Arroz 1 kg',
  unidad: 'unidad',
  codigos: ['7701234567890'],
  plu: null,
};
const tomate = { id: 'tomate', nombre: 'Tomate', unidad: 'kilogramo', codigos: [], plu: '42' };

beforeEach(async () => {
  await Promise.all(baseLocal().tables.map((tabla) => tabla.clear()));
  await guardarCatalogo(NEGOCIO, [arroz, tomate]);
});

describe('catálogo del equipo', () => {
  it('encuentra por código de barras, etiqueta de la balanza y PLU', async () => {
    const doce = '200004201250';
    const etiqueta = `${doce}${digitoDeControlEan13(doce)}`;

    expect((await buscarEnCatalogo(NEGOCIO, '7701234567890', 5))?.id).toBe('arroz');
    expect(await buscarEnCatalogo(NEGOCIO, etiqueta, 5)).toMatchObject({
      id: 'tomate',
      cantidadEtiqueta: '1.250',
    });
    expect((await buscarEnCatalogo(NEGOCIO, '0042', 5))?.id).toBe('tomate');
    expect(await buscarEnCatalogo(NEGOCIO, '999', 5)).toBeNull();
  });

  it('es de cada negocio, y se reemplaza completo al actualizarlo', async () => {
    expect(await buscarEnCatalogo(OTRO, '7701234567890', 5)).toBeNull();
    await guardarCatalogo(NEGOCIO, [tomate]);
    expect(await buscarEnCatalogo(NEGOCIO, '7701234567890', 5)).toBeNull();
  });

  it('guarda datos sueltos por negocio', async () => {
    await guardarDato(NEGOCIO, 'teclas', [{ id: 'pan' }]);
    expect(await leerDato(NEGOCIO, 'teclas')).toEqual([{ id: 'pan' }]);
    expect(await leerDato(OTRO, 'teclas')).toBeUndefined();
  });
});

describe('ventas guardadas', () => {
  /** @param {string} uuid @param {number} creadaEn */
  const venta = (uuid, creadaEn, tenantId = NEGOCIO) => ({
    uuidOffline: uuid,
    tenantId,
    cuerpo: { uuidOffline: uuid },
    lineas: [],
    total: '1000',
    creadaEn,
    estado: /** @type {const} */ ('pendiente'),
    error: null,
  });

  it('salen en el orden en que se vendieron, solo las del negocio', async () => {
    await guardarVentaSinEnviar(venta('b', 2));
    await guardarVentaSinEnviar(venta('a', 1));
    await guardarVentaSinEnviar(venta('c', 3, OTRO));

    expect((await ventasSinEnviar(NEGOCIO)).map((guardada) => guardada.uuidOffline)).toEqual([
      'a',
      'b',
    ]);
  });

  it('se marcan con problema y se quitan al enviarse', async () => {
    await guardarVentaSinEnviar(venta('a', 1));
    await actualizarVentaSinEnviar('a', {
      estado: 'error',
      error: { codigo: 'CAJA_CERRADA', mensaje: 'La caja está cerrada' },
    });
    expect((await ventasSinEnviar(NEGOCIO))[0]?.estado).toBe('error');

    await quitarVentaSinEnviar('a');
    expect(await ventasSinEnviar(NEGOCIO)).toEqual([]);
  });
});
