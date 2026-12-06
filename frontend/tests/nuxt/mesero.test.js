// @ts-check
// Pruebas de las pantallas del mesero con un backend simulado: tomar pedido, mapa de mesas,
// avisos de platos listos y la mesa que ya pagó y espera sus platos.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, toRef } from 'vue';
import TomarPedido from '~/components/pedidos/TomarPedido.vue';
import { usePedidoEnCurso } from '~/composables/usePedidoEnCurso.js';
import PaginaAvisos from '~/pages/avisos.vue';
import PedidoCerrado from '~/components/pedidos/PedidoCerrado.vue';
import PaginaMesas from '~/pages/mesas/index.vue';
import { useCajaStore } from '~/stores/caja.js';
import { useMenuStore } from '~/stores/menu.js';
import { useSesionStore } from '~/stores/sesion.js';
import { simularBackend, errorDelApi } from './ayudantes.js';

const { fetchFalso, navegarFalso } = vi.hoisted(() => ({
  fetchFalso: vi.fn(),
  navegarFalso: vi.fn(),
}));
mockNuxtImport('$fetch', () => fetchFalso);
mockNuxtImport('navigateTo', () => navegarFalso);

const AHORA = new Date().toISOString();

const MESAS = [
  { id: 'm1', nombre: 'Mesa 1', zona: 'Salón', capacidad: 4, estado: 'libre' },
  { id: 'm4', nombre: 'Mesa 4', zona: 'Salón', capacidad: 6, estado: 'ocupada' },
];

/** Pedido de la Mesa 4 con un plato listo (del mesero de la sesión). */
const PEDIDO_MESA_4 = {
  id: 'p4',
  mesaId: 'm4',
  mesa: { id: 'm4', nombre: 'Mesa 4' },
  meseroId: 'laura',
  estado: 'enviado_a_cocina',
  total: '38000',
  abiertoEn: new Date(Date.now() - 32 * 60_000).toISOString(),
  items: [
    {
      id: 'i1',
      productoId: 'p1',
      cantidad: '2',
      estadoCocina: 'listo',
      notas: 'Sin cebolla',
      producto: { nombre: 'IND Classic Artesanal' },
    },
    {
      id: 'i2',
      productoId: 'p2',
      cantidad: '1',
      estadoCocina: 'preparando',
      notas: null,
      producto: { nombre: 'Gaseosa personal' },
    },
  ],
};

/**
 * Pedido nuevo como lo responde el API.
 * @param {string} id
 * @param {number} numeroDeItems
 */
const pedidoNuevo = (id, numeroDeItems) => ({
  id,
  mesaId: 'm1',
  mesa: { id: 'm1', nombre: 'Mesa 1' },
  meseroId: 'laura',
  estado: 'abierto',
  total: String(12000 * numeroDeItems),
  abiertoEn: new Date().toISOString(),
  items: [],
});

beforeEach(() => {
  fetchFalso.mockReset();
  navegarFalso.mockReset();
  // "Ver los de todos" se recuerda en el dispositivo: cada prueba empieza sin él.
  localStorage.removeItem('zenda:avisos-de-todos');
  const sesion = useSesionStore();
  sesion.usuario = { id: 'laura', nombre: 'Laura', email: 'laura@x.test', rol: 'mesero' };
});
// Cada prueba vuelve a la pantalla de happy-dom por defecto (1024 × 768).
afterEach(() => pantalla(1024, 768));

/**
 * Cambia el tamaño de la pantalla simulada. En el mapa de mesas, desde 1024 px tocar una mesa
 * ocupada abre la vista rápida; en pantallas más chicas abre su pedido.
 * @param {number} width
 * @param {number} height
 */
function pantalla(width, height) {
  const ventana =
    /** @type {{ happyDOM: { setViewport: (tamano: { width: number, height: number }) => void } }} */ (
      /** @type {unknown} */ (window)
    );
  ventana.happyDOM.setViewport({ width, height });
}

describe('tomar un pedido nuevo', () => {
  it('tocar varios productos muy rápido crea UN solo pedido y agrega el resto a ese', async () => {
    let itemsAgregados = 0;
    simularBackend(fetchFalso, {
      'GET /mesas': () => MESAS,
      'GET /pedidos': () => [],
      'POST /pedidos': async () => {
        await new Promise((resolver) => setTimeout(resolver, 20));
        return pedidoNuevo('nuevo-1', 1);
      },
      'POST /pedidos/nuevo-1/items': () => pedidoNuevo('nuevo-1', 1 + ++itemsAgregados),
    });
    const alCrear = vi.fn();
    /** @type {ReturnType<typeof usePedidoEnCurso> | undefined} */
    let pedidoEnCurso;
    const Envoltura = defineComponent({
      props: { pedidoId: { type: String, default: '' }, mesaId: { type: String, default: '' } },
      setup(props) {
        pedidoEnCurso = usePedidoEnCurso({
          pedidoId: toRef(props, 'pedidoId'),
          mesaId: toRef(props, 'mesaId'),
          alCrear,
        });
        return () => h('div');
      },
    });
    await mountSuspended(Envoltura, { props: { mesaId: 'm1' } });
    const producto = { id: 'p1', nombre: 'IND Classic Artesanal' };

    await Promise.all([
      pedidoEnCurso?.agregar(producto),
      pedidoEnCurso?.agregar(producto),
      pedidoEnCurso?.agregar(producto),
    ]);

    const rutas = fetchFalso.mock.calls.map(
      ([ruta, opciones]) => `${opciones?.method ?? 'GET'} ${ruta}`,
    );
    expect(rutas.filter((r) => r === 'POST /pedidos')).toHaveLength(1);
    expect(rutas.filter((r) => r === 'POST /pedidos/nuevo-1/items')).toHaveLength(2);
    expect(alCrear).toHaveBeenCalledExactlyOnceWith('nuevo-1');
    // Mientras tanto, el contador de la tarjeta ya mostraba los 3.
    expect(pedidoEnCurso?.total.value).toBe('36000');
  });

  it('si la caja está cerrada, lo avisa y la marca como cerrada', async () => {
    simularBackend(fetchFalso, {
      'GET /mesas': () => MESAS,
      'POST /pedidos': () => {
        throw errorDelApi(409, 'CAJA_CERRADA');
      },
    });
    /** @type {ReturnType<typeof usePedidoEnCurso> | undefined} */
    let pedidoEnCurso;
    const Envoltura = defineComponent({
      setup() {
        pedidoEnCurso = usePedidoEnCurso({
          pedidoId: ref(''),
          mesaId: ref('m1'),
          alCrear: () => {},
        });
        return () => h('div');
      },
    });
    await mountSuspended(Envoltura);

    await pedidoEnCurso?.agregar({ id: 'p1', nombre: 'IND Classic' });

    expect(useCajaStore().abierta).toBe(false);
  });
});

describe('mapa de mesas', () => {
  it('muestra cada mesa con su estado y resalta la que tiene platos listos', async () => {
    simularBackend(fetchFalso, {
      'GET /mesas': () => MESAS,
      'GET /pedidos': () => [PEDIDO_MESA_4],
      'GET /caja/estado': () => ({ abierta: true, turnoId: 't1', abiertoEn: '' }),
    });

    const pagina = await mountSuspended(PaginaMesas);

    await vi.waitFor(() => expect(pagina.text()).toContain('Mesa 4'));
    expect(pagina.text()).toContain('Libre');
    expect(pagina.text()).toContain('¡Listo!');
    // El contador "Platos listos" del resumen (el valor final, el que oye un lector de pantalla).
    const contador = pagina
      .findAll('[aria-label="Filtrar mesas"] button')
      .find((boton) => boton.text().includes('Platos listos'));
    expect(contador?.find('.sr-only').text()).toBe('1');
    expect(pagina.text()).not.toContain('La caja está cerrada');
  });

  it('en el celular, una mesa que ya pagó sigue ocupada hasta que le lleven los platos: tocarla abre ese pedido', async () => {
    pantalla(390, 844);
    const pagado = { ...mesa4ConDosListos(), estado: 'pagado', enviadoACocinaEn: AHORA };
    simularBackend(fetchFalso, {
      'GET /mesas': () => MESAS,
      // Nada por cobrar; en la cocina sigue el pedido ya cobrado.
      'GET /pedidos': (opciones) => (opciones.query?.cocina ? [pagado] : []),
      'GET /caja/estado': () => ({ abierta: true, turnoId: 't1', abiertoEn: '' }),
    });

    const pagina = await mountSuspended(PaginaMesas);

    await vi.waitFor(() => expect(pagina.text()).toContain('Pagada'));
    expect(pagina.text()).toContain('¡Listo!');
    await pagina.find('button[aria-label^="Mesa 4"]').trigger('click');
    expect(navegarFalso).toHaveBeenCalledWith('/pedidos/p4');
  });

  it('en tablet y PC, tocar una mesa ocupada abre la vista rápida y ahí se entregan sus platos listos', async () => {
    pantalla(1280, 800);
    // Con precios: la vista rápida muestra la cuenta (2 × 17.000 + 4.000 = 38.000).
    const pedido = {
      ...PEDIDO_MESA_4,
      items: PEDIDO_MESA_4.items.map((item, indice) => ({
        ...item,
        precioUnitario: indice === 0 ? '17000' : '4000',
      })),
    };
    /** @type {unknown[]} */
    const entregas = [];
    simularBackend(fetchFalso, {
      'GET /mesas': () => MESAS,
      'GET /pedidos': () => [pedido],
      'GET /caja/estado': () => ({ abierta: true, turnoId: 't1', abiertoEn: '' }),
      'PATCH /pedidos/p4/cocina': (opciones) => {
        entregas.push(opciones.body);
        return {
          ...pedido,
          items: pedido.items.map((item) =>
            item.estadoCocina === 'listo' ? { ...item, estadoCocina: 'entregado' } : item,
          ),
        };
      },
    });

    const pagina = await mountSuspended(PaginaMesas);
    await vi.waitFor(() => expect(pagina.text()).toContain('Mesa 4'));
    await pagina.find('button[aria-label^="Mesa 4"]').trigger('click');

    // La vista rápida, al lado del mapa: no se sale de la pantalla.
    const vistaRapida = () => pagina.find('aside[aria-label="Vista rápida de Mesa 4"]');
    await vi.waitFor(() => expect(vistaRapida().exists()).toBe(true));
    expect(navegarFalso).not.toHaveBeenCalled();
    expect(vistaRapida().text()).toContain('IND Classic Artesanal');
    expect(vistaRapida().find('a[href="/pedidos/p4"]').exists()).toBe(true);

    const entregar = vistaRapida()
      .findAll('button')
      .find((boton) => boton.text().includes('Entregar el plato listo'));
    await entregar?.trigger('click');
    await vi.waitFor(() => expect(entregas).toEqual([{ estadoCocina: 'entregado' }]));
  });

  it('una mesa ocupada sin nada en curso deja tomar un pedido nuevo', async () => {
    simularBackend(fetchFalso, {
      'GET /mesas': () => MESAS,
      'GET /pedidos': () => [],
      'GET /caja/estado': () => ({ abierta: true, turnoId: 't1', abiertoEn: '' }),
    });

    const pagina = await mountSuspended(PaginaMesas);
    await vi.waitFor(() => expect(pagina.text()).toContain('Mesa 4'));
    await pagina.find('button[aria-label^="Mesa 4"]').trigger('click');

    await vi.waitFor(() => expect(navegarFalso).toHaveBeenCalledWith('/pedidos/nuevo?mesa=m4'));
  });

  it('con la caja cerrada, lo avisa arriba', async () => {
    simularBackend(fetchFalso, {
      'GET /mesas': () => MESAS,
      'GET /pedidos': () => [],
      'GET /caja/estado': () => ({ abierta: false, turnoId: null, abiertoEn: null }),
    });

    const pagina = await mountSuspended(PaginaMesas);

    await vi.waitFor(() => expect(pagina.text()).toContain('La caja está cerrada'));
    expect(pagina.text()).toContain('Pide al cajero que la abra');
  });
});

/** La Mesa 4 con sus dos platos listos, con los precios que trae el API. */
function mesa4ConDosListos() {
  const pedido = structuredClone(PEDIDO_MESA_4);
  pedido.items[1].estadoCocina = 'listo';
  pedido.items[0].precioUnitario = '15000';
  pedido.items[1].precioUnitario = '8000';
  return pedido;
}

describe('avisos de platos listos', () => {
  /**
   * El pedido de la Mesa 4, tomado por otra persona.
   * @param {string} id Quién lo tomó.
   * @param {{ nombre: string, rol: string }} mesero
   */
  const tomadoPor = (id, mesero) => ({ ...structuredClone(PEDIDO_MESA_4), meseroId: id, mesero });

  it('un pedido que tomó el dueño le aparece a todos los meseros, con quién lo tomó', async () => {
    simularBackend(fetchFalso, {
      'GET /pedidos': () => [tomadoPor('kevin', { nombre: 'Kevin Acevedo', rol: 'dueno' })],
    });

    const pagina = await mountSuspended(PaginaAvisos);

    await vi.waitFor(() => expect(pagina.text()).toContain('Lo tomó Kevin'));
    expect(pagina.text()).toContain('1 mesa con platos listos');
  });

  it('los de otro mesero no se mezclan, pero dice que los hay y deja verlos', async () => {
    simularBackend(fetchFalso, {
      'GET /pedidos': () => [tomadoPor('andres', { nombre: 'Andrés Ruiz', rol: 'mesero' })],
    });

    const pagina = await mountSuspended(PaginaAvisos);
    await vi.waitFor(() =>
      expect(pagina.text()).toContain('Hay 1 mesa con platos listos de otros meseros'),
    );
    await pagina
      .findAll('button')
      .find((boton) => boton.text().includes('Ver los de todos'))
      ?.trigger('click');

    await vi.waitFor(() => expect(pagina.text()).toContain('Lo tomó Andrés'));
    expect(pagina.text()).toContain('1 mesa con platos listos');
  });

  it('una tarjeta por mesa; con un solo plato listo, "Entregado" lo entrega', async () => {
    simularBackend(fetchFalso, {
      'GET /pedidos': () => [structuredClone(PEDIDO_MESA_4)],
      'PATCH /pedidos/p4/cocina': () => ({
        ...PEDIDO_MESA_4,
        items: [{ ...PEDIDO_MESA_4.items[0], estadoCocina: 'entregado' }, PEDIDO_MESA_4.items[1]],
      }),
    });

    const pagina = await mountSuspended(PaginaAvisos);
    await vi.waitFor(() => expect(pagina.text()).toContain('IND Classic Artesanal'));
    expect(pagina.text()).toContain('1 mesa con platos listos');
    expect(pagina.text()).toContain('Sin cebolla');
    // La gaseosa sigue en la cocina: se avisará cuando esté lista.
    expect(pagina.text()).toContain('1 aún en la cocina');

    const entregado = pagina.findAll('button').find((boton) => boton.text().includes('Entregado'));
    await entregado?.trigger('click');

    await vi.waitFor(() => expect(pagina.text()).toContain('No hay platos listos por ahora'));
    const [, opciones] =
      fetchFalso.mock.calls.find(([ruta]) => ruta === '/pedidos/p4/cocina') ?? [];
    expect(opciones.body).toEqual({ estadoCocina: 'entregado' });
  });

  it('varios platos de una mesa: "Entregar todo" o uno por uno', async () => {
    const pedido = mesa4ConDosListos();
    simularBackend(fetchFalso, {
      'GET /pedidos': () => [structuredClone(pedido)],
      'PATCH /pedidos/p4/items/i2/cocina': () => ({
        ...pedido,
        items: [pedido.items[0], { ...pedido.items[1], estadoCocina: 'entregado' }],
      }),
    });

    const pagina = await mountSuspended(PaginaAvisos);
    await vi.waitFor(() => expect(pagina.text()).toContain('Entregar todo (2)'));
    // Una sola tarjeta para los dos platos.
    expect(pagina.findAll('article')).toHaveLength(1);

    // Se lleva solo la gaseosa: la mesa queda con un plato listo.
    await pagina.find('button[aria-label="Entregado: Gaseosa personal"]').trigger('click');

    await vi.waitFor(() => expect(pagina.text()).not.toContain('Entregar todo (2)'));
    expect(pagina.text()).toContain('1 plato listo');
  });
});

describe('cuenta de la mesa', () => {
  it('con platos listos, "Entregar todo" los entrega de una vez', async () => {
    const pedido = mesa4ConDosListos();
    simularBackend(fetchFalso, {
      'GET /pedidos/p4': () => structuredClone(pedido),
      'GET /menu': () => [],
      'GET /mesas': () => [{ id: 'm4', nombre: 'Mesa 4', zona: 'Salón', capacidad: 4 }],
      'GET /caja/estado': () => ({ abierta: true }),
      'PATCH /pedidos/p4/cocina': () => ({
        ...pedido,
        items: pedido.items.map((item) => ({ ...item, estadoCocina: 'entregado' })),
      }),
    });

    const pantalla = await mountSuspended(TomarPedido, { props: { pedidoId: 'p4' } });
    await vi.waitFor(() => expect(pantalla.text()).toContain('2 platos listos para llevar'));
    await pantalla
      .findAll('button')
      .find((boton) => boton.text().includes('Entregar todo'))
      ?.trigger('click');

    await vi.waitFor(() => expect(pantalla.text()).not.toContain('platos listos para llevar'));
    const [, opciones] =
      fetchFalso.mock.calls.find(([ruta]) => ruta === '/pedidos/p4/cocina') ?? [];
    expect(opciones.body).toEqual({ estadoCocina: 'entregado' });
  });
});

describe('promociones en el menú', () => {
  afterEach(() => {
    useSesionStore().negocio = null;
  });

  it('cada plato muestra las que rigen ahora y lo que le falta a la mesa para completarlas', async () => {
    // Un negocio propio: la lista de hoy se guarda por negocio.
    useSesionStore().negocio = {
      id: 'cafe-promos',
      nombre: 'Café Promos',
      nit: '900000001',
      tipoNegocio: 'restaurante',
    };
    const pedido = {
      ...PEDIDO_MESA_4,
      total: '8000',
      items: [
        {
          id: 'i1',
          productoId: 'cerveza',
          cantidad: '1',
          precioUnitario: '8000',
          descuento: '0',
          estadoCocina: 'pendiente',
          notas: null,
          creadoEn: AHORA,
          producto: { nombre: 'Cerveza' },
        },
      ],
    };
    const producto = (/** @type {string} */ id, /** @type {string} */ nombre) => ({
      id,
      nombre,
      descripcion: null,
      precio: '8000',
      grupos: [],
    });
    simularBackend(fetchFalso, {
      'GET /pedidos/p4': () => structuredClone(pedido),
      'GET /menu': () => [
        {
          id: 'bebidas',
          nombre: 'Bebidas',
          productos: [producto('cerveza', 'Cerveza'), producto('limonada', 'Limonada')],
        },
      ],
      'GET /mesas': () => [{ id: 'm4', nombre: 'Mesa 4', zona: 'Salón', capacidad: 4 }],
      'GET /caja/estado': () => ({ abierta: true }),
      'GET /promociones/hoy': () => [
        {
          id: 'promo',
          productoId: 'cerveza',
          nombre: 'Cerveza 2x1',
          tipo: 'lleve_pague',
          porcentaje: null,
          lleve: 2,
          pague: 1,
          cantidadMinima: null,
          precioPromocion: null,
          desde: null,
          hasta: null,
          diasSemana: [],
          horaDesde: null,
          horaHasta: null,
        },
      ],
    });

    // El menú se guarda para toda la sesión: otra prueba ya trajo uno vacío.
    await useMenuStore().cargar({ forzar: true });
    const pantalla = await mountSuspended(TomarPedido, { props: { pedidoId: 'p4' } });

    await vi.waitFor(() => expect(pantalla.text()).toContain('Con 1 más, 1 sale gratis'));
    const cerveza = pantalla.find('button[aria-label^="Agregar Cerveza"]');
    expect(cerveza.attributes('aria-label')).toContain(
      'Cerveza 2x1: 2x1. Con 1 más, 1 sale gratis',
    );
    // La limonada no tiene promoción.
    const limonada = pantalla.find('button[aria-label^="Agregar Limonada"]');
    expect(limonada.attributes('aria-label')).toBe('Agregar Limonada, $\u00a08.000');
  });
});

describe('pedido ya cobrado', () => {
  it('una mesa que espera sus platos: se entregan los listos o se pide algo más', async () => {
    const pagado = {
      ...mesa4ConDosListos(),
      estado: 'pagado',
      enviadoACocinaEn: AHORA,
      cerradoEn: AHORA,
      pagos: [],
    };
    simularBackend(fetchFalso, {
      'GET /pedidos/p4': () => structuredClone(pagado),
      'GET /menu': () => [],
      'GET /mesas': () => [],
      'GET /caja/estado': () => ({ abierta: true }),
      'PATCH /pedidos/p4/cocina': () => ({
        ...pagado,
        items: pagado.items.map((item) => ({ ...item, estadoCocina: 'entregado' })),
      }),
    });

    const pantalla = await mountSuspended(TomarPedido, { props: { pedidoId: 'p4' } });
    await vi.waitFor(() => expect(pantalla.text()).toContain('Cobrado · faltan platos por llevar'));
    expect(pantalla.find('a[href="/pedidos/nuevo?mesa=m4"]').exists()).toBe(true);

    await pantalla
      .findAll('button')
      .find((boton) => boton.text().includes('Entregar 2 platos listos'))
      ?.trigger('click');

    await vi.waitFor(() => expect(pantalla.text()).toContain('Pedido cobrado'));
    const [, opciones] =
      fetchFalso.mock.calls.find(([ruta]) => ruta === '/pedidos/p4/cocina') ?? [];
    expect(opciones.body).toEqual({ estadoCocina: 'entregado' });
  });

  it('cobrado sin pasar por la cocina: «No va a cocina» lo entrega y vuelve', async () => {
    const venta = {
      id: 'v1',
      tipo: 'mostrador',
      numero: 16,
      mesa: null,
      estado: 'pagado',
      total: '4000',
      abiertoEn: AHORA,
      enviadoACocinaEn: null,
      cerradoEn: AHORA,
      items: [
        {
          id: 'i1',
          cantidad: '1',
          precioUnitario: '4000',
          estadoCocina: 'pendiente',
          producto: { nombre: 'Gaseosa personal' },
        },
      ],
      pagos: [],
    };
    simularBackend(fetchFalso, {
      'POST /pedidos/v1/entregar': () => ({
        ...venta,
        items: venta.items.map((item) => ({ ...item, estadoCocina: 'entregado' })),
      }),
    });

    const vista = await mountSuspended(PedidoCerrado, {
      props: { pedido: venta, volverA: '/caja' },
    });
    expect(vista.text()).toContain('Falta enviarlo a la cocina');
    await vista
      .findAll('button')
      .find((boton) => boton.text().includes('No va a cocina'))
      ?.trigger('click');

    await vi.waitFor(() => expect(navegarFalso).toHaveBeenCalledWith('/caja'));
    expect(fetchFalso.mock.calls.map(([ruta]) => ruta)).toEqual(['/pedidos/v1/entregar']);
  });
});
