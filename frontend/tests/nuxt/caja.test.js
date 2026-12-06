// @ts-check
// Pruebas de la caja con un backend simulado: abrir la caja, la pantalla con el turno (sus
// tarjetas, la lista con filtros y cómo va el turno), el cobro completo con propina, efectivo
// y cambio, qué pasa con la cocina si se cobra antes de enviar el pedido, qué pasa si la
// señal falla al cobrar (nunca se cobra dos veces) y los retiros y gastos del cajón (sin PIN).
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AbrirCaja from '~/components/caja/AbrirCaja.vue';
import MovimientoDeCaja from '~/components/cajas/MovimientoDeCaja.vue';
import ModalCobro from '~/components/caja/ModalCobro.vue';
import PedidosDeCaja from '~/components/caja/PedidosDeCaja.vue';
import ResumenTurno from '~/components/caja/ResumenTurno.vue';
import PaginaCaja from '~/pages/caja/index.vue';
import { useCajaStore } from '~/stores/caja.js';
import { useSesionStore } from '~/stores/sesion.js';
import { errorDeRed, errorDelApi, simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

const ESPACIO_FIJO = '\u00a0';
/** @param {string} valor Por ejemplo "38.000". */
const pesos = (valor) => `$${ESPACIO_FIJO}${valor}`;

const PEDIDO = {
  id: 'p1',
  mesaId: 'm4',
  mesa: { id: 'm4', nombre: 'Mesa 4' },
  meseroId: 'laura',
  estado: 'enviado_a_cocina',
  enviadoACocinaEn: new Date().toISOString(),
  subtotal: '35185.18',
  impuestos: '2814.82',
  total: '38000',
  propinaSugerida: '3518.00',
  abiertoEn: new Date().toISOString(),
  items: [
    {
      id: 'i1',
      productoId: 'a',
      cantidad: '2',
      precioUnitario: '12000',
      estadoCocina: 'listo',
      notas: null,
      producto: { nombre: 'IND Classic Artesanal' },
    },
    {
      id: 'i2',
      productoId: 'b',
      cantidad: '1',
      precioUnitario: '14000',
      estadoCocina: 'listo',
      notas: null,
      producto: { nombre: 'IND Bacon Artesanal' },
    },
  ],
};

const TURNO = {
  id: 't1',
  abiertoEn: new Date().toISOString(),
  montoInicial: '100000',
  resumen: {
    ventasPorMetodo: {
      efectivo: '30000.00',
      tarjeta: '8000.00',
      transferencia: '0.00',
      otro: '0.00',
    },
    totalCobrado: '38000.00',
    totalVendido: '36000.00',
    propinas: '2000.00',
    efectivoEsperado: '130000.00',
    pedidos: { pagados: 1, abiertos: 1, anulados: 0 },
  },
};

/** Botón del documento (los modales se dibujan fuera del componente) por su texto. */
const botonConTexto = (/** @type {string} */ texto) =>
  /** @type {HTMLButtonElement | undefined} */ (
    [...document.querySelectorAll('button')].find((boton) => boton.textContent?.includes(texto))
  );

/**
 * Escribe en un campo del documento como lo haría el usuario.
 * @param {HTMLInputElement} campo
 * @param {string} valor
 */
function escribir(campo, valor) {
  campo.value = valor;
  campo.dispatchEvent(new Event('input', { bubbles: true }));
}

beforeEach(() => {
  fetchFalso.mockReset();
  document.body.querySelectorAll('[role="dialog"]').forEach((dialogo) => dialogo.remove());
  useSesionStore().usuario = { id: 'c1', nombre: 'Camilo', email: 'c@x.test', rol: 'cajero' };
});

describe('abrir la caja', () => {
  it('con un monto rápido abre la caja con esa base', async () => {
    simularBackend(fetchFalso, {
      'POST /caja/abrir': () => ({ id: 't1' }),
      'GET /caja/actual': () => TURNO,
    });
    const pantalla = await mountSuspended(AbrirCaja);

    await pantalla
      .findAll('button')
      .find((b) => b.text() === pesos('100.000'))
      ?.trigger('click');
    await pantalla.find('form').trigger('submit');

    await vi.waitFor(() => {
      const [, opciones] = fetchFalso.mock.calls.find(([ruta]) => ruta === '/caja/abrir') ?? [];
      expect(opciones?.body).toEqual({ montoInicial: '100000' });
    });
  });
});

describe('pantalla de caja', () => {
  it('sin turno abierto, invita a abrir la caja', async () => {
    simularBackend(fetchFalso, {
      'GET /caja/actual': () => {
        throw errorDelApi(404, 'SIN_TURNO_ABIERTO');
      },
      'GET /pedidos': () => [],
    });

    const pagina = await mountSuspended(PaginaCaja);

    await vi.waitFor(() => expect(pagina.text()).toContain('Abre la caja para empezar a vender'));
  });

  it('con turno abierto, muestra el resumen y los pedidos por cobrar', async () => {
    simularBackend(fetchFalso, {
      'GET /caja/actual': () => TURNO,
      'GET /pedidos': () => [PEDIDO],
    });

    const pagina = await mountSuspended(PaginaCaja);

    await vi.waitFor(() => expect(pagina.text()).toContain('Mesa 4'));
    expect(pagina.text()).toContain('Efectivo en el cajón');
    expect(pagina.text()).toContain(pesos('130.000'));
  });

  it('las tarjetas dicen en cuántas ventas, de dónde sale el efectivo y cuánto falta', async () => {
    simularBackend(fetchFalso, {
      'GET /caja/actual': () => TURNO,
      'GET /pedidos': () => [PEDIDO],
    });

    const pagina = await mountSuspended(PaginaCaja);

    await vi.waitFor(() => expect(pagina.text()).toContain('Mesa 4'));
    expect(pagina.text()).toContain(`1 venta · promedio ${pesos('36.000')}`);
    expect(pagina.text()).toContain(`Base ${pesos('100.000')} + ${pesos('30.000')} cobrados`);
    expect(pagina.text()).toContain('1 cuenta abierta');
  });

  it('con devoluciones, lo vendido ya las resta y dice cuánto', async () => {
    const tarjetas = await mountSuspended(ResumenTurno, {
      props: {
        montoInicial: '100000.00',
        resumen: {
          ...TURNO.resumen,
          totalVendido: '32933.00',
          devoluciones: { cantidad: 1, valor: '3067.00', efectivo: '3067.00' },
        },
      },
    });

    expect(tarjetas.text()).toContain(`Menos ${pesos('3.067')} devueltos`);
    expect(tarjetas.text()).not.toContain('promedio');
  });

  it('sin nada por cobrar, invita a vender y muestra cómo va el turno', async () => {
    simularBackend(fetchFalso, {
      'GET /caja/actual': () => TURNO,
      'GET /pedidos': () => [],
    });

    const pagina = await mountSuspended(PaginaCaja);

    await vi.waitFor(() => expect(pagina.text()).toContain('Todo cobrado'));
    expect(pagina.text()).toContain('Cómo va el turno');
    // Lo cobrado por método: $ 30.000 en efectivo y $ 8.000 con tarjeta.
    expect(pagina.text()).toContain(pesos('8.000'));
    expect(pagina.text()).toContain('Pedido cobrado');
  });
});

describe('lista de pedidos por cobrar', () => {
  const MOSTRADOR = {
    ...PEDIDO,
    id: 'p2',
    mesaId: null,
    mesa: null,
    tipo: 'mostrador',
    numero: 16,
    nombreCliente: 'Ana',
  };

  it('se filtra por tipo de pedido, con cuántos hay de cada uno', async () => {
    const lista = await mountSuspended(PedidosDeCaja, {
      props: { pedidos: [{ ...PEDIDO, tipo: 'mesa' }, MOSTRADOR] },
    });
    const filtro = (/** @type {string} */ texto) =>
      lista.findAll('[aria-pressed]').find((boton) => boton.text().startsWith(texto));

    expect(filtro('Todos')?.text()).toContain('2');
    expect(filtro('Mostrador')?.text()).toContain('1');

    await filtro('Mostrador')?.trigger('click');

    expect(lista.text()).toContain('#16 · Ana');
    expect(lista.text()).not.toContain('Mesa 4');
  });

  it('sin pedidos, ofrece vender o registrar un domicilio', async () => {
    const lista = await mountSuspended(PedidosDeCaja, { props: { pedidos: [] } });

    await lista
      .findAll('button')
      .find((boton) => boton.text().includes('Nuevo domicilio'))
      ?.trigger('click');

    expect(lista.emitted('nuevo-domicilio')).toHaveLength(1);
  });
});

describe('cobrar', () => {
  it('con la propina sugerida y un billete de $ 50.000: cobra total + propina y muestra el cambio', async () => {
    simularBackend(fetchFalso, {
      'GET /pedidos/p1': () => PEDIDO,
      'POST /pedidos/p1/cobrar': () => ({
        pedido: { ...PEDIDO, estado: 'pagado' },
        cambio: '8482.00',
        advertencias: [],
      }),
    });
    await mountSuspended(ModalCobro, { props: { pedidoId: 'p1', abierto: true } });
    await vi.waitFor(() => expect(botonConTexto('Sugerida')).toBeDefined());

    // 1. El cliente acepta la propina sugerida: el total a pagar sube a $ 41.518.
    botonConTexto('Sugerida')?.click();
    await vi.waitFor(() => expect(document.body.textContent).toContain(pesos('41.518')));

    // 2. Paga con un billete de $ 50.000: el cambio se ve antes de confirmar.
    const recibido = /** @type {HTMLInputElement} */ (
      document.querySelector('input[aria-label="Efectivo recibido"]')
    );
    escribir(recibido, '50000');
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain(`Cambio: ${pesos('8.482')}`),
    );

    // 3. Confirmar envía los pagos y la propina.
    const confirmar = botonConTexto('Confirmar cobro');
    expect(confirmar?.disabled).toBe(false);
    confirmar?.click();

    await vi.waitFor(() => expect(document.body.textContent).toContain('Devuelve'));
    const [, opciones] =
      fetchFalso.mock.calls.find(([ruta]) => ruta === '/pedidos/p1/cobrar') ?? [];
    expect(opciones.body).toEqual({
      pagos: [{ metodo: 'efectivo', monto: '41518', recibido: '50000' }],
      propina: '3518.00',
    });
  });

  it('no deja confirmar si lo recibido no alcanza', async () => {
    simularBackend(fetchFalso, { 'GET /pedidos/p1': () => PEDIDO });
    await mountSuspended(ModalCobro, { props: { pedidoId: 'p1', abierto: true } });
    await vi.waitFor(() =>
      expect(document.querySelector('input[aria-label="Efectivo recibido"]')).not.toBeNull(),
    );

    escribir(
      /** @type {HTMLInputElement} */ (
        document.querySelector('input[aria-label="Efectivo recibido"]')
      ),
      '20000',
    );

    await vi.waitFor(() => expect(document.body.textContent).toContain('No alcanza para'));
    expect(botonConTexto('Confirmar cobro')?.disabled).toBe(true);
  });
});

describe('cobrar con mala señal', () => {
  /** El pedido como queda en el servidor si el cobro sí llegó: pagó con un billete de $ 50.000. */
  const PEDIDO_COBRADO = {
    ...PEDIDO,
    estado: 'pagado',
    cerradoEn: new Date().toISOString(),
    pagos: [{ metodo: 'efectivo', monto: '38000.00', recibido: '50000.00' }],
  };

  /** Llamadas al cobro. */
  const cobrosEnviados = () =>
    fetchFalso.mock.calls.filter(([ruta]) => ruta === '/pedidos/p1/cobrar');

  /** Abre el cobro y lo deja listo para confirmar (un pago en efectivo por el total). */
  async function abrirCobro() {
    await mountSuspended(ModalCobro, { props: { pedidoId: 'p1', abierto: true } });
    await vi.waitFor(() => expect(botonConTexto('Confirmar cobro')?.disabled).toBe(false));
  }

  it('si la respuesta se pierde pero el cobro llegó: "Ya quedó cobrado", con su cambio', async () => {
    let enElServidor = PEDIDO;
    simularBackend(fetchFalso, {
      'GET /pedidos/p1': () => enElServidor,
      'POST /pedidos/p1/cobrar': () => {
        enElServidor = PEDIDO_COBRADO;
        throw errorDeRed();
      },
    });
    await abrirCobro();

    botonConTexto('Confirmar cobro')?.click();

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('Este pedido ya quedó cobrado'),
    );
    expect(document.body.textContent).toContain('No le cobres otra vez al cliente');
    expect(document.body.textContent).toContain(pesos('12.000'));
    // Un solo intento: el cobro nunca se repite solo.
    expect(cobrosEnviados()).toHaveLength(1);
  });

  it('si el cobro no llegó, lo dice y deja cobrar de nuevo', async () => {
    let senal = false;
    simularBackend(fetchFalso, {
      'GET /pedidos/p1': () => PEDIDO,
      'POST /pedidos/p1/cobrar': () => {
        if (!senal) throw errorDeRed();
        return { pedido: { ...PEDIDO, estado: 'pagado' }, cambio: '0.00', advertencias: [] };
      },
    });
    await abrirCobro();

    botonConTexto('Confirmar cobro')?.click();
    await vi.waitFor(() => expect(document.body.textContent).toContain('El cobro no llegó'));
    expect(cobrosEnviados()).toHaveLength(1);

    senal = true;
    botonConTexto('Confirmar cobro')?.click();

    await vi.waitFor(() => expect(document.body.textContent).toContain('Cobro registrado'));
    expect(cobrosEnviados()).toHaveLength(2);
  });

  it('si tampoco se puede revisar, no deja cobrar sin revisar primero', async () => {
    let senal = true;
    let enElServidor = PEDIDO;
    simularBackend(fetchFalso, {
      'GET /pedidos/p1': () => {
        if (!senal) throw errorDeRed();
        return enElServidor;
      },
      'POST /pedidos/p1/cobrar': () => {
        // El cobro llega, pero la señal se cae antes de la respuesta.
        enElServidor = PEDIDO_COBRADO;
        senal = false;
        throw errorDeRed();
      },
    });
    await abrirCobro();

    botonConTexto('Confirmar cobro')?.click();
    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('no sabemos si el cobro llegó'),
    );

    // Vuelve la señal: confirmar primero revisa, ve que ya se cobró y no cobra otra vez.
    senal = true;
    botonConTexto('Confirmar cobro')?.click();

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('Este pedido ya quedó cobrado'),
    );
    expect(cobrosEnviados()).toHaveLength(1);
  });
});

describe('cobrado antes de ir a la cocina', () => {
  /**
   * El pedido por cobrar, sin enviar a la cocina.
   * @param {Record<string, unknown>} cambios Su id, tipo, mesa o cliente.
   */
  const sinEnviar = (cambios) => ({
    ...PEDIDO,
    estado: 'abierto',
    enviadoACocinaEn: null,
    items: PEDIDO.items.map((item) => ({ ...item, estadoCocina: 'pendiente' })),
    ...cambios,
  });
  const DE_MESA = sinEnviar({ tipo: 'mesa' });
  const DE_MOSTRADOR = sinEnviar({ id: 'p2', tipo: 'mostrador', mesaId: null, mesa: null });
  const DOMICILIO = sinEnviar({ id: 'p3', tipo: 'domicilio', mesaId: null, mesa: null });

  /**
   * Simula el cobro del pedido y lo que se decida después con la cocina.
   * @param {any} pedido
   */
  function simularCobro(pedido) {
    const pagado = { ...pedido, estado: 'pagado', cerradoEn: new Date().toISOString() };
    simularBackend(fetchFalso, {
      [`GET /pedidos/${pedido.id}`]: () => pedido,
      [`POST /pedidos/${pedido.id}/cobrar`]: () => ({
        pedido: pagado,
        cambio: '0.00',
        advertencias: [],
      }),
      [`POST /pedidos/${pedido.id}/enviar-cocina`]: () => ({
        ...pagado,
        enviadoACocinaEn: new Date().toISOString(),
      }),
      [`POST /pedidos/${pedido.id}/entregar`]: () => ({
        ...pagado,
        items: pagado.items.map((item) => ({ ...item, estadoCocina: 'entregado' })),
      }),
    });
  }

  /**
   * Abre el cobro del pedido y lo confirma con el valor exacto.
   * @param {string} pedidoId
   */
  async function cobrar(pedidoId) {
    const modal = await mountSuspended(ModalCobro, { props: { pedidoId, abierto: true } });
    await vi.waitFor(() => expect(botonConTexto('Confirmar cobro')?.disabled).toBe(false));
    botonConTexto('Confirmar cobro')?.click();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Cobro registrado'));
    return modal;
  }

  /** La X de la ventana (su texto depende del idioma de Nuxt UI). */
  const BOTON_CERRAR =
    '[role="dialog"] button[aria-label="Cerrar"], [role="dialog"] button[aria-label="Close"]';

  /** Rutas que se llamaron con POST. */
  const rutasPost = () =>
    fetchFalso.mock.calls
      .filter(([, opciones]) => opciones?.method === 'POST')
      .map(([ruta]) => ruta);

  it('de una mesa: pide enviarlo y no deja cerrar la ventana sin decidir', async () => {
    simularCobro(DE_MESA);
    const modal = await cobrar('p1');

    expect(document.body.textContent).toContain('Falta enviarlo a la cocina');
    expect(botonConTexto('No va a cocina')).toBeDefined();
    // Ni «Listo» ni la X: solo las dos decisiones.
    expect(botonConTexto('Listo')).toBeUndefined();
    expect(document.querySelector(BOTON_CERRAR)).toBeNull();

    // La caja suelta el pedido elegido al cobrar: igual se envía el que se cobró.
    await modal.setProps({ pedidoId: '' });
    botonConTexto('Enviar a cocina')?.click();

    await vi.waitFor(() => expect(modal.emitted('update:abierto')).toContainEqual([false]));
    expect(rutasPost()).toContain('/pedidos/p1/enviar-cocina');
  });

  it('de mostrador: «No va a cocina» lo entrega de una vez', async () => {
    simularCobro(DE_MOSTRADOR);
    const modal = await cobrar('p2');

    botonConTexto('No va a cocina')?.click();

    await vi.waitFor(() => expect(modal.emitted('update:abierto')).toContainEqual([false]));
    expect(rutasPost()).toContain('/pedidos/p2/entregar');
    expect(rutasPost()).not.toContain('/pedidos/p2/enviar-cocina');
  });

  it('un domicilio solo puede ir a la cocina', async () => {
    simularCobro(DOMICILIO);
    await cobrar('p3');

    expect(document.body.textContent).toContain('Falta enviarlo a la cocina');
    expect(botonConTexto('Enviar a cocina')).toBeDefined();
    expect(botonConTexto('No va a cocina')).toBeUndefined();
  });

  it('si ya estaba en la cocina, «Listo» cierra como siempre', async () => {
    simularCobro(PEDIDO);
    const modal = await cobrar('p1');

    expect(document.body.textContent).not.toContain('Falta enviarlo a la cocina');
    expect(document.querySelector(BOTON_CERRAR)).not.toBeNull();
    botonConTexto('Listo')?.click();

    await vi.waitFor(() => expect(modal.emitted('update:abierto')).toContainEqual([false]));
  });
});

describe('retiros y gastos del cajón', () => {
  const GASTO = {
    id: 'g1',
    tipo: 'egreso',
    monto: '12000.00',
    motivo: 'Pago del hielo',
    creadoEn: new Date().toISOString(),
    hechoPor: { id: 'c1', nombre: 'Camilo' },
    autorizadoPor: { id: 'c1', nombre: 'Camilo' },
  };
  const RETIRO = { ...GASTO, id: 'r1', tipo: 'retiro', monto: '50000.00', motivo: null };

  it('el cajero registra un gasto sin PIN, y sale el comprobante', async () => {
    window.print = vi.fn();
    const caja = useCajaStore();
    caja.turno = structuredClone({ ...TURNO, movimientos: [] });
    caja.estadoTurno = 'listo';
    simularBackend(fetchFalso, {
      'POST /caja/movimientos': () => GASTO,
      'GET /caja/actual': () => TURNO,
    });
    const modal = await mountSuspended(MovimientoDeCaja, {
      props: { tipo: 'egreso', abierto: false },
    });
    await modal.setProps({ abierto: true });
    await flushPromises();
    const ventana = () => document.querySelector('[role="dialog"]');

    expect(ventana()?.textContent).toContain('Pagar un gasto con la caja');
    expect(ventana()?.textContent).toContain('Queda en el cierre de caja a tu nombre.');
    escribir(
      /** @type {HTMLInputElement} */ (ventana()?.querySelector('input[aria-label="Cuánto"]')),
      '12000',
    );
    escribir(
      /** @type {HTMLInputElement} */ (
        ventana()?.querySelector('input[placeholder="Pago del hielo"]')
      ),
      'Pago del hielo',
    );
    await flushPromises();
    botonConTexto('Registrar el gasto')?.click();
    await flushPromises();

    const [, opciones] = fetchFalso.mock.calls.find(([ruta]) => ruta === '/caja/movimientos') ?? [];
    // Sin caja (el restaurante tiene una sola) y sin PIN.
    expect(opciones?.body).toEqual({ tipo: 'egreso', monto: '12000', motivo: 'Pago del hielo' });
    expect(modal.emitted('registrado')).toHaveLength(1);
    expect(window.print).toHaveBeenCalledOnce();
    modal.unmount();
  });

  it('la caja dice cuánto salió del cajón, en qué y quién lo sacó', async () => {
    simularBackend(fetchFalso, {
      'GET /caja/actual': () => ({
        ...TURNO,
        resumen: {
          ...TURNO.resumen,
          retiros: '50000.00',
          egresos: '12000.00',
          efectivoEsperado: '68000.00',
        },
        movimientos: [GASTO, RETIRO],
      }),
      'GET /pedidos': () => [PEDIDO],
    });

    const pagina = await mountSuspended(PaginaCaja);

    await vi.waitFor(() => expect(pagina.text()).toContain('Efectivo que salió del cajón'));
    expect(pagina.text()).toContain('1 retiro y 1 gasto en el turno.');
    expect(pagina.text()).toMatch(/Gasto\s+· Pago del hielo/);
    expect(pagina.text()).toContain(`Base + cobrado − ${pesos('62.000')} sacados`);
    expect(pagina.findAll('button').some((boton) => boton.text() === 'Efectivo')).toBe(true);
  });
});
