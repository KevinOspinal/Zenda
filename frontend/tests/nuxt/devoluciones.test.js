// @ts-check
// Pruebas de las devoluciones y los cambios de SuperZenda con un backend simulado: devolver
// productos desde Últimos recibos (lo que se devuelve con la promoción repartida, el PIN del
// supervisor para un cajero, el comprobante), una venta de la que ya no se puede devolver nada
// y el cambio: el saldo a favor entra como pago al cobrar lo nuevo en la caja rápida.
import 'fake-indexeddb/auto';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UltimosRecibos from '~/components/caja/UltimosRecibos.vue';
import CobroRapido from '~/components/ventaRapida/CobroRapido.vue';
import { useCajaStore } from '~/stores/caja.js';
import { useCambioStore } from '~/stores/cambio.js';
import { useSesionStore } from '~/stores/sesion.js';
import { useVentaRapidaStore } from '~/stores/ventaRapida.js';
import { montarEnLaApp, simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

const ESPACIO_FIJO = ' ';
/** @param {string} valor */
const pesos = (valor) => `$${ESPACIO_FIJO}${valor}`;

const HACE_DOS_DIAS = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();

/** El recibo de la venta como lo lista GET /recibos: 3 leches en 3×2 y 1,25 kg de tomate. */
const reciboEnLista = () => ({
  id: 'r7',
  pedidoId: 'p1',
  numero: 7,
  emitidoEn: HACE_DOS_DIAS,
  pedido: {
    tipo: 'mostrador',
    numero: 1288,
    nombreCliente: null,
    total: '15200',
    estado: 'pagado',
    turno: { cerradoEn: null },
    mesa: null,
    pagos: [{ metodo: 'efectivo' }],
    devoluciones: [],
  },
});

/** Lo que se puede devolver de esa venta (GET /devoluciones/venta/p1). */
const paraDevolver = (cambios = {}) => ({
  venta: {
    id: 'p1',
    numero: 1288,
    recibo: 7,
    cobradaEn: HACE_DOS_DIAS,
    total: '15200',
    cliente: null,
    pagadoConPuntos: '0.00',
    devuelto: '0.00',
    devolverHasta: new Date(Date.now() + 28 * 24 * 60 * 60 * 1000).toISOString(),
    noSePuede: null,
    ...cambios,
  },
  items: [
    {
      id: 'i1',
      productoId: 'leche',
      nombre: 'Leche entera 1 L',
      unidad: 'unidad',
      cantidad: '3',
      precioUnitario: '4600',
      descuento: '4600',
      promocion: 'Leche 3x2',
      devuelto: '0',
    },
    {
      id: 'i2',
      productoId: 'tomate',
      nombre: 'Tomate chonto',
      unidad: 'kilogramo',
      cantidad: '1.25',
      precioUnitario: '4800',
      descuento: '0',
      promocion: null,
      devuelto: '0',
    },
  ],
  devoluciones: [],
});

/** La devolución como la responde POST /devoluciones. */
const devolucionHecha = (/** @type {any} */ cuerpo) => ({
  devolucion: {
    id: 'd3',
    numero: 3,
    valor: '3067.00',
    efectivo: '3067.00',
    puntosDevueltos: 0,
    puntosQuitados: 0,
    motivo: cuerpo.motivo,
    esCambio: cuerpo.esCambio,
    encabezado: { nombre: 'Supermercado El Ahorro', nit: '900777888' },
    creadoEn: new Date().toISOString(),
    hechaPor: { id: 'u1', nombre: 'Camilo' },
    autorizadaPor: cuerpo.supervisorId ? { id: 'diana', nombre: 'Diana Cárdenas' } : null,
    turno: { caja: { nombre: 'Caja 2' } },
    pedido: { id: 'p1', numero: 1288, cerradoEn: HACE_DOS_DIAS, recibo: { numero: 7 } },
    items: [
      {
        id: 'x1',
        cantidad: '1',
        valor: '3067.00',
        danado: false,
        producto: { nombre: 'Leche entera 1 L', unidad: 'unidad' },
      },
    ],
  },
  repetida: false,
});

/** @param {'cajero' | 'supervisor'} rol */
function sesionEnElSupermercado(rol) {
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Camilo', email: 'camilo@elahorro.test', rol };
  sesion.negocio = {
    id: 'n7',
    nombre: 'Supermercado El Ahorro',
    nit: '900777888',
    regimenImpuesto: 'no_responsable',
    tipoNegocio: 'supermercado',
  };
  useCajaStore().elegirCaja({ id: 'c2', nombre: 'Caja 2' });
}

/**
 * Botón de la ventana abierta (la última) cuyo texto cumple la condición.
 * @param {(texto: string) => boolean} cumple
 */
function botonDeLaVentana(cumple) {
  const ventanas = document.querySelectorAll('[role="dialog"]');
  const ventana = ventanas[ventanas.length - 1];
  return /** @type {HTMLButtonElement | undefined} */ (
    [...(ventana?.querySelectorAll('button') ?? [])].find((boton) =>
      cumple(boton.textContent?.trim() ?? ''),
    )
  );
}

/** @param {string} etiqueta */
const botonConEtiqueta = (etiqueta) =>
  /** @type {HTMLButtonElement | null} */ (
    document.querySelector(`button[aria-label="${etiqueta}"]`)
  );

/** Cuerpo de la última llamada a una ruta. */
const cuerpoDe = (/** @type {string} */ llamada) =>
  fetchFalso.mock.calls.findLast(
    ([ruta, opciones]) => `${opciones?.method ?? 'GET'} ${ruta}` === llamada,
  )?.[1]?.body;

const imprimir = vi.fn();

beforeEach(() => {
  localStorage.clear();
  fetchFalso.mockReset();
  imprimir.mockReset();
  window.print = imprimir;
  document.body.querySelectorAll('[role="dialog"]').forEach((dialogo) => dialogo.remove());
});

afterEach(() => {
  useCambioStore().terminar();
});

/** Abre Últimos recibos y "Devolver" en el recibo No. 000007. */
async function abrirDevolver() {
  const lista = await montarEnLaApp(UltimosRecibos, { abierto: true, delSupermercado: true });
  await vi.waitFor(() =>
    expect(botonConEtiqueta('Devolver productos del recibo No. 000007')).not.toBeNull(),
  );
  botonConEtiqueta('Devolver productos del recibo No. 000007')?.click();
  await vi.waitFor(() => expect(document.body.textContent).toContain('Leche 3x2'));
  return lista;
}

describe('devolver productos desde los últimos recibos', () => {
  it('el supervisor devuelve una leche del 3×2: dos tercios del precio, en efectivo', async () => {
    sesionEnElSupermercado('supervisor');
    simularBackend(fetchFalso, {
      'GET /recibos': () => [reciboEnLista()],
      'GET /devoluciones/venta/p1': () => paraDevolver(),
      'POST /devoluciones': (opciones) => devolucionHecha(opciones.body),
      'GET /caja/actual': () => ({ id: 't1', montoInicial: '100000', resumen: {} }),
    });
    const lista = await abrirDevolver();
    // "Devolver" y, apenas se elige algo, con su valor: "Devolver $ 3.067".
    const devolver = () => botonDeLaVentana((texto) => /^Devolver( \$.*)?$/.test(texto));

    // Sin productos ni motivo no se puede.
    expect(devolver()?.disabled).toBe(true);
    botonConEtiqueta('Devolver una más de Leche entera 1 L')?.click();
    await flushPromises();
    // Pagó 9.200 por las tres: una vale 3.067 (el descuento repartido).
    expect(devolver()?.textContent).toContain(pesos('3.067'));
    botonDeLaVentana((texto) => texto === 'Se equivocó de producto')?.click();
    await flushPromises();
    devolver()?.click();
    await flushPromises();

    const cuerpo = cuerpoDe('POST /devoluciones');
    expect(cuerpo).toEqual({
      pedidoId: 'p1',
      cajaId: 'c2',
      claveIdempotencia: expect.any(String),
      motivo: 'Se equivocó de producto',
      esCambio: false,
      items: [{ itemId: 'i1', cantidad: '1', danado: false }],
    });
    await vi.waitFor(() => expect(document.body.textContent).toContain('Devuélvele en efectivo'));
    expect(document.body.textContent).toContain('Devolución No. 000003');
    // El comprobante sale solo (abre el cajón) y la venta ya no se anula desde la lista.
    expect(imprimir).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain('Con devolución');
    expect(botonConEtiqueta('Anular la venta del recibo No. 000007')).toBeNull();
    lista.unmount();
  });

  it('el tomate a granel se devuelve todo o nada, y si llegó dañado va a mermas', async () => {
    sesionEnElSupermercado('supervisor');
    simularBackend(fetchFalso, {
      'GET /recibos': () => [reciboEnLista()],
      'GET /devoluciones/venta/p1': () => paraDevolver(),
      'POST /devoluciones': (opciones) => devolucionHecha(opciones.body),
      'GET /caja/actual': () => ({ id: 't1', montoInicial: '100000', resumen: {} }),
    });
    const lista = await abrirDevolver();

    botonDeLaVentana((texto) => texto.startsWith('Devolver 1,25'))?.click();
    await flushPromises();
    const danado = /** @type {HTMLElement | null} */ (
      [...document.querySelectorAll('[role="dialog"] button[role="checkbox"]')].at(-1) ?? null
    );
    danado?.click();
    botonDeLaVentana((texto) => texto === 'Llegó dañado')?.click();
    await flushPromises();
    botonDeLaVentana((texto) => texto.startsWith('Devolver $'))?.click();
    await flushPromises();

    expect(cuerpoDe('POST /devoluciones').items).toEqual([
      { itemId: 'i2', cantidad: '1.25', danado: true },
    ]);
    lista.unmount();
  });

  it('una cajera necesita el PIN del supervisor', async () => {
    sesionEnElSupermercado('cajero');
    simularBackend(fetchFalso, {
      'GET /recibos': () => [reciboEnLista()],
      'GET /devoluciones/venta/p1': () => paraDevolver(),
      'GET /autorizaciones/quienes-autorizan': () => [
        { id: 'diana', nombre: 'Diana Cárdenas', rol: 'supervisor' },
      ],
      'POST /devoluciones': (opciones) => devolucionHecha(opciones.body),
      'GET /caja/actual': () => ({ id: 't1', montoInicial: '100000', resumen: {} }),
    });
    const lista = await abrirDevolver();
    const autorizar = () => botonDeLaVentana((texto) => texto.startsWith('Autorizar'));

    botonConEtiqueta('Devolver una más de Leche entera 1 L')?.click();
    botonDeLaVentana((texto) => texto === 'Ya no lo quiere')?.click();
    await flushPromises();
    expect(autorizar()?.disabled).toBe(true);
    for (const digito of ['4', '8', '3', '1']) {
      botonDeLaVentana((texto) => texto === digito)?.click();
      await flushPromises();
    }
    autorizar()?.click();
    await flushPromises();

    expect(cuerpoDe('POST /devoluciones')).toMatchObject({
      motivo: 'Ya no lo quiere',
      supervisorId: 'diana',
      pin: '4831',
    });
    lista.unmount();
  });

  it('si ya no se puede (pasó el plazo), dice por qué y no deja devolver', async () => {
    sesionEnElSupermercado('supervisor');
    simularBackend(fetchFalso, {
      'GET /recibos': () => [reciboEnLista()],
      'GET /devoluciones/venta/p1': () =>
        paraDevolver({ noSePuede: 'Pasaron más de 30 días desde la compra.' }),
    });
    const lista = await montarEnLaApp(UltimosRecibos, { abierto: true, delSupermercado: true });
    await vi.waitFor(() =>
      expect(botonConEtiqueta('Devolver productos del recibo No. 000007')).not.toBeNull(),
    );
    botonConEtiqueta('Devolver productos del recibo No. 000007')?.click();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('Pasaron más de 30 días desde la compra.'),
    );

    expect(botonDeLaVentana((texto) => texto.startsWith('Devolver $'))).toBeUndefined();
    lista.unmount();
  });
});

describe('el cambio', () => {
  it('la devolución de un cambio deja el saldo a favor en la caja rápida', async () => {
    sesionEnElSupermercado('supervisor');
    simularBackend(fetchFalso, {
      'GET /recibos': () => [reciboEnLista()],
      'GET /devoluciones/venta/p1': () => paraDevolver(),
      'POST /devoluciones': (opciones) => devolucionHecha(opciones.body),
      'GET /caja/actual': () => ({ id: 't1', montoInicial: '100000', resumen: {} }),
    });
    const lista = await abrirDevolver();

    botonConEtiqueta('Devolver una más de Leche entera 1 L')?.click();
    /** @type {HTMLElement | null} */ (
      document.querySelector('[role="dialog"] button[role="switch"]')
    )?.click();
    botonDeLaVentana((texto) => texto === 'Se equivocó de producto')?.click();
    await flushPromises();
    botonDeLaVentana((texto) => texto.startsWith('Cambiar'))?.click();
    await flushPromises();

    expect(cuerpoDe('POST /devoluciones').esCambio).toBe(true);
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('Saldo a favor para el cambio'),
    );
    expect(useCambioStore().saldo).toMatchObject({ numeros: [3] });
    expect(useCambioStore().saldo?.valor.toFixed(0)).toBe('3067');
    expect(botonDeLaVentana((texto) => texto === 'Ir a la caja rápida')).toBeDefined();
    lista.unmount();
  });

  /** Confirma el cobro (el botón está fuera del formulario, en el pie de la ventana). */
  const enviarElCobro = () =>
    document.querySelector('#cobro-rapido')?.dispatchEvent(new Event('submit'));

  /** Una leche de $4.200 en la caja rápida, con el cobro abierto. */
  async function cobrarLaLeche() {
    const venta = useVentaRapidaStore();
    venta.prepararParaElNegocio();
    venta.agregarProducto(
      {
        id: 'leche',
        nombre: 'Leche entera 1 L',
        marca: null,
        precio: '4200',
        unidad: 'unidad',
        activo: true,
      },
      { cantidad: '1', pesado: false },
    );
    // Se abre después de montarlo, como en la caja (F12): así arma los pagos al abrir.
    const cobro = await mountSuspended(CobroRapido, { props: { abierto: false } });
    await cobro.setProps({ abierto: true });
    return cobro;
  }

  it('al cobrar lo nuevo, el saldo entra como efectivo y el cliente paga la diferencia', async () => {
    sesionEnElSupermercado('cajero');
    simularBackend(fetchFalso, {
      'POST /ventas': () => ({
        pedido: { id: 'p2', estado: 'pagado' },
        cambio: '0.00',
        advertencias: [],
        repetida: false,
      }),
    });
    useCambioStore().empezar({ numero: 3, efectivo: '3067.00' });
    const cobro = await cobrarLaLeche();

    await vi.waitFor(() => expect(document.body.textContent).toContain('Por cobrar'));
    const confirmar = botonDeLaVentana((texto) => texto.startsWith('Confirmar cobro'));
    expect(confirmar?.textContent).toContain(pesos('1.133'));
    enviarElCobro();
    await flushPromises();

    expect(cuerpoDe('POST /ventas').pagos).toEqual([
      { metodo: 'efectivo', monto: '3067.00', referencia: 'Devolución No. 000003' },
      { metodo: 'efectivo', monto: '1133' },
    ]);
    expect(useCambioStore().saldo).toBeNull();
    cobro.unmount();
  });

  it('si el saldo es mayor que lo nuevo, no se cobra nada y se dice cuánto devolverle', async () => {
    sesionEnElSupermercado('cajero');
    simularBackend(fetchFalso, {
      'POST /ventas': () => ({
        pedido: { id: 'p2', estado: 'pagado' },
        cambio: '0.00',
        advertencias: [],
        repetida: false,
      }),
    });
    useCambioStore().empezar({ numero: 3, efectivo: '5000.00' });
    const cobro = await cobrarLaLeche();

    const confirmar = await vi.waitFor(() => {
      const boton = botonDeLaVentana((texto) => texto.startsWith('Confirmar ·'));
      expect(boton).toBeDefined();
      return boton;
    });
    expect(confirmar?.textContent).toContain(`devuélvele ${pesos('800')}`);
    enviarElCobro();
    await flushPromises();

    expect(cuerpoDe('POST /ventas').pagos).toEqual([
      { metodo: 'efectivo', monto: '4200.00', referencia: 'Devolución No. 000003' },
    ]);
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(`Incluye ${pesos('800')} del saldo a favor`),
    );
    cobro.unmount();
  });
});
