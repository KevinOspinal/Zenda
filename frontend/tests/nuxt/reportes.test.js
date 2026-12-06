// @ts-check
// Pruebas del tablero de reportes con un backend simulado.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { setActivePinia } from 'pinia';
import { UApp } from '#components';
import { useNuxtApp } from '#imports';
import TopProductos from '~/components/reportes/TopProductos.vue';
import PaginaReportes from '~/pages/reportes.vue';
import { rangoDePeriodo } from '~/utils/periodos.js';
import { simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

const ESPACIO_FIJO = '\u00a0';
/** @param {string} valor */
const pesos = (valor) => `$${ESPACIO_FIJO}${valor}`;

const RANGO = { desde: '2026-10-28', hasta: '2026-10-28' };

/** Monta la página dentro de <UApp>, como en la app real: las gráficas usan sus tooltips. */
const montarPagina = () =>
  mountSuspended(defineComponent({ render: () => h(UApp, null, () => h(PaginaReportes)) }));

/** Resumen de un día con 3 ventas, la hora pico a la 1 p. m. y una anulación. */
const resumenConVentas = () => ({
  rango: RANGO,
  ventas: 3,
  total: '58000.00',
  subtotal: '53703.70',
  impuestos: '4296.30',
  ajusteRedondeo: '0.00',
  propinas: '4000.00',
  ticketPromedio: '19333.33',
  anulaciones: { cantidad: 1, total: '10000.00' },
  porHora: [
    { hora: 12, ventas: 1, total: '28000.00' },
    { hora: 13, ventas: 2, total: '30000.00' },
  ],
  porDia: [{ fecha: '2026-10-28', ventas: 3, total: '58000.00' }],
  porTipo: [
    { tipo: 'mesa', ventas: 2, total: '43000.00' },
    { tipo: 'mostrador', ventas: 0, total: '0.00' },
    { tipo: 'domicilio', ventas: 1, total: '15000.00' },
  ],
  porOrigen: [
    { origen: 'local', ventas: 2, total: '43000.00' },
    { origen: 'whatsapp', ventas: 1, total: '15000.00' },
    { origen: 'telefono', ventas: 0, total: '0.00' },
    { origen: 'otro', ventas: 0, total: '0.00' },
  ],
});

/** Productos más vendidos; se puede cambiar el nombre del primero. */
const productosVendidos = (primero = 'IND Classic Artesanal') => ({
  rango: RANGO,
  total: '58000.00',
  productos: [
    {
      productoId: 'a',
      producto: primero,
      categoria: 'Hamburguesas',
      cantidad: '3',
      total: '36000.00',
      participacion: '62.07',
    },
    {
      productoId: 'b',
      producto: 'Gaseosa personal 400 ml',
      categoria: 'Bebidas',
      cantidad: '3',
      total: '12000.00',
      participacion: '20.69',
    },
  ],
});

const metodosDePago = () => ({
  rango: RANGO,
  total: '62000.00',
  metodos: [
    { metodo: 'efectivo', pagos: 2, total: '40000.00', participacion: '64.52' },
    { metodo: 'tarjeta', pagos: 1, total: '22000.00', participacion: '35.48' },
    { metodo: 'transferencia', pagos: 0, total: '0.00', participacion: '0.00' },
    { metodo: 'otro', pagos: 0, total: '0.00', participacion: '0.00' },
  ],
});

/** Opciones vendidas: dos adiciones con precio y dos términos (sin costo). */
const opcionesVendidas = () => ({
  rango: RANGO,
  total: '15000.00',
  opciones: [
    { grupo: 'Adiciones', nombre: 'Tocineta', cantidad: '3', total: '9000.00' },
    { grupo: 'Adiciones', nombre: 'Queso', cantidad: '2', total: '6000.00' },
    { grupo: 'Término de la carne', nombre: 'Bien asado', cantidad: '2', total: '0.00' },
    { grupo: 'Término de la carne', nombre: '3/4', cantidad: '5', total: '0.00' },
  ],
});

/** Lo descontado con las promociones: el 2x1 y una que se borró. */
const promocionesUsadas = () => ({
  rango: RANGO,
  total: '20000.00',
  cuentas: 3,
  promociones: [
    {
      promocionId: 'p1',
      nombre: 'Cerveza 2x1',
      producto: 'Cerveza',
      cuentas: 2,
      descuento: '16000.00',
    },
    {
      promocionId: null,
      nombre: 'Promoción borrada',
      producto: 'Hamburguesa',
      cuentas: 1,
      descuento: '4000.00',
    },
  ],
});
/** Sin promociones usadas en el periodo. */
const sinPromociones = () => ({ rango: RANGO, total: '0.00', cuentas: 0, promociones: [] });

/** Backend con ventas en el periodo. */
function conVentas() {
  simularBackend(fetchFalso, {
    'GET /reportes/resumen': resumenConVentas,
    'GET /reportes/por-producto': () => productosVendidos(),
    'GET /reportes/por-metodo-pago': metodosDePago,
    'GET /reportes/por-opcion': opcionesVendidas,
    'GET /reportes/promociones': promocionesUsadas,
  });
}

beforeEach(() => {
  setActivePinia(useNuxtApp().$pinia);
  fetchFalso.mockReset();
  // Sin datos del plan, la sesión tiene todos los módulos (también las promociones).
  useSesionStore().negocio = null;
});

describe('tablero de reportes', () => {
  it('pide los cinco reportes del día de hoy (hora de Colombia)', async () => {
    conVentas();
    await montarPagina();

    await vi.waitFor(() => expect(fetchFalso).toHaveBeenCalledTimes(5));
    const [, opciones] = fetchFalso.mock.calls[0];
    expect(opciones.query).toEqual(rangoDePeriodo('hoy'));
  });

  it('muestra los indicadores, la hora pico, el top de productos y los métodos de pago', async () => {
    conVentas();
    const pagina = await montarPagina();

    await vi.waitFor(() => expect(pagina.text()).toContain('IND Classic Artesanal'));
    const texto = pagina.text();
    expect(texto).toContain('Número de ventas');
    expect(texto).toContain('Hora pico: 1 p. m.');
    expect(texto).toContain('La hora pico fue a la 1 p. m.');
    expect(texto).not.toContain('p. m..');
    expect(texto).toContain(pesos('19.333,33'));
    expect(texto).toContain(`Por ${pesos('10.000')}`);
    expect(texto).toContain('62,07');
    expect(texto).toContain('Métodos de pago');
    expect(texto).toContain('Efectivo');
    expect(texto).toContain('64,52');
    // Ventas por canal: por tipo de pedido y por dónde llegaron.
    expect(texto).toContain('Ventas por canal');
    expect(texto).toContain('Domicilio');
    expect(texto).toContain('WhatsApp');
  });

  it('con devoluciones, las ventas dicen cuánto restaron', async () => {
    simularBackend(fetchFalso, {
      'GET /reportes/resumen': () => ({
        ...resumenConVentas(),
        devoluciones: { cantidad: 2, total: '12267.00' },
      }),
      'GET /reportes/por-producto': () => productosVendidos(),
      'GET /reportes/por-metodo-pago': metodosDePago,
      'GET /reportes/por-opcion': opcionesVendidas,
      'GET /reportes/promociones': sinPromociones,
    });
    const pagina = await montarPagina();

    await vi.waitFor(() =>
      expect(pagina.text()).toContain(`Menos ${pesos('12.267')} devueltos · base`),
    );
  });

  it('muestra las adiciones con lo que dejaron y las opciones sin costo más pedidas', async () => {
    conVentas();
    const pagina = await montarPagina();

    await vi.waitFor(() => expect(pagina.text()).toContain('Adiciones y opciones'));
    const texto = pagina.text();
    expect(texto).toContain(`dejaron ${pesos('15.000')} extra`);
    expect(texto).toContain(`+${pesos('9.000')}`);
    expect(texto).toContain('Adiciones · 3 veces');
    // Sin costo: de la más pedida a la menos pedida.
    expect(texto.indexOf('3/4')).toBeLessThan(texto.indexOf('Bien asado'));
    expect(texto).toContain('× 5');
  });

  it('muestra lo descontado con cada promoción', async () => {
    conVentas();
    const pagina = await montarPagina();

    await vi.waitFor(() => expect(pagina.text()).toContain('Cerveza 2x1'));
    const texto = pagina.text();
    expect(texto).toContain(`Se descontaron ${pesos('20.000')} en 3 cuentas`);
    expect(texto).toContain('Cerveza · 2 cuentas');
    expect(texto).toContain(`−${pesos('16.000')}`);
    expect(texto).toContain('Promoción borrada');
    expect(texto).toContain('Hamburguesa · 1 cuenta');
  });

  it('sin el módulo de promociones no las pide', async () => {
    const sesion = useSesionStore();
    sesion.negocio = {
      id: 'n1',
      nombre: 'La Fonda',
      nit: '900000000',
      tipoNegocio: 'restaurante',
      modulos: ['reportes'],
    };
    conVentas();
    const pagina = await montarPagina();

    await vi.waitFor(() => expect(pagina.text()).toContain('IND Classic Artesanal'));
    expect(fetchFalso).toHaveBeenCalledTimes(4);
    expect(fetchFalso.mock.calls.map(([ruta]) => ruta)).not.toContain('/reportes/promociones');
    expect(pagina.text()).not.toContain('Cerveza 2x1');
  });

  it('si el dueño cambia de periodo antes de que llegue la respuesta, muestra solo el último', async () => {
    const hoy = rangoDePeriodo('hoy').desde;
    /** @type {(resumen: object) => void} */
    let responderHoy = () => {};
    simularBackend(fetchFalso, {
      // El resumen de hoy tarda; el de ayer llega de inmediato.
      'GET /reportes/resumen': ({ query }) =>
        query.desde === hoy
          ? new Promise((resolver) => {
              responderHoy = resolver;
            })
          : resumenConVentas(),
      'GET /reportes/por-producto': ({ query }) =>
        productosVendidos(query.desde === hoy ? 'Vendido hoy' : 'Vendido ayer'),
      'GET /reportes/por-metodo-pago': metodosDePago,
      'GET /reportes/por-opcion': opcionesVendidas,
      'GET /reportes/promociones': sinPromociones,
    });
    const pagina = await montarPagina();

    const botonAyer = pagina.findAll('button').find((boton) => boton.text() === 'Ayer');
    expect(botonAyer).toBeDefined();
    await botonAyer?.trigger('click');
    await vi.waitFor(() => expect(pagina.text()).toContain('Vendido ayer'));

    // La respuesta de hoy llega tarde y se descarta.
    responderHoy(resumenConVentas());
    await flushPromises();
    expect(pagina.text()).toContain('Vendido ayer');
    expect(pagina.text()).not.toContain('Vendido hoy');
  });

  it('sin ventas en el periodo, lo dice claramente', async () => {
    simularBackend(fetchFalso, {
      'GET /reportes/resumen': () => ({
        rango: RANGO,
        ventas: 0,
        total: '0.00',
        subtotal: '0.00',
        impuestos: '0.00',
        ajusteRedondeo: '0.00',
        propinas: '0.00',
        ticketPromedio: '0.00',
        anulaciones: { cantidad: 0, total: '0.00' },
        porHora: [],
        porDia: [],
      }),
      'GET /reportes/por-producto': () => ({ rango: RANGO, total: '0.00', productos: [] }),
      'GET /reportes/por-metodo-pago': () => ({ rango: RANGO, total: '0.00', metodos: [] }),
      'GET /reportes/por-opcion': () => ({ rango: RANGO, total: '0.00', opciones: [] }),
      'GET /reportes/promociones': sinPromociones,
    });
    const pagina = await montarPagina();

    await vi.waitFor(() => expect(pagina.text()).toContain('Aún no hay ventas en este periodo'));
  });

  it('el top muestra los 10 primeros productos y deja abrir la lista completa', async () => {
    const productos = Array.from({ length: 12 }, (_, i) => ({
      productoId: `p${i + 1}`,
      producto: `Producto ${i + 1}`,
      categoria: 'Varios',
      cantidad: '1',
      total: String(12000 - i * 500),
      participacion: '8.33',
    }));
    const top = await mountSuspended(TopProductos, { props: { productos } });

    expect(top.findAll('li')).toHaveLength(10);
    expect(top.text()).not.toContain('Producto 12');

    await top.find('button').trigger('click');
    expect(top.findAll('li')).toHaveLength(12);
    expect(top.text()).toContain('Producto 12');
    expect(top.text()).toContain('Ver solo los 10 primeros');
  });
});
