// @ts-check
// Pruebas de los negocios sin factura electrónica con un backend simulado: el recibo de venta
// (con cómo pagar por Bre-B), imprimirlo al cobrar, reimprimirlo desde los últimos recibos,
// anular desde ahí una venta de un supermercado, cambiar cómo factura el negocio y los datos
// del recibo.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DatosDelRecibo from '~/components/admin/DatosDelRecibo.vue';
import FacturacionDelNegocio from '~/components/admin/FacturacionDelNegocio.vue';
import FormularioProducto from '~/components/admin/FormularioProducto.vue';
import ModalCobro from '~/components/caja/ModalCobro.vue';
import UltimosRecibos from '~/components/caja/UltimosRecibos.vue';
import ReciboDeVenta from '~/components/recibos/ReciboDeVenta.vue';
import { useSesionStore } from '~/stores/sesion.js';
import { encabezadoDelRecibo, pedidoDeLaVentaGuardada } from '~/utils/ventasSinConexion.js';
import { montarEnLaApp, simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

const ESPACIO_FIJO = '\u00a0';
/** @param {string} valor */
const pesos = (valor) => `$${ESPACIO_FIJO}${valor}`;

const ENCABEZADO = {
  nombre: 'La Esquina',
  nit: '1020304050',
  ciudad: 'Cali',
  direccion: 'Carrera 2 # 98-22',
  telefono: '312 333 4444',
  pieRecibo: '¡Gracias por tu compra!',
};

/** Pedido de mostrador sin impuestos, ya cobrado con un billete de $20.000. */
const PEDIDO_COBRADO = {
  id: 'p1',
  tipo: 'mostrador',
  numero: 16,
  nombreCliente: 'Ana',
  mesa: null,
  estado: 'pagado',
  subtotal: '15000',
  impuestos: '0',
  total: '15000',
  propina: '0',
  valorDomicilio: '0',
  propinaSugerida: '0.00',
  abiertoEn: new Date().toISOString(),
  items: [
    {
      id: 'i1',
      cantidad: '1',
      precioUnitario: '15000',
      estadoCocina: 'entregado',
      notas: 'Sin cebolla',
      producto: { nombre: 'IND Classic Artesanal' },
    },
  ],
  pagos: [{ id: 'pg1', metodo: 'efectivo', monto: '15000', recibido: '20000' }],
  mesero: { nombre: 'Camilo Torres', rol: 'cajero' },
  cliente: null,
  recibo: { numero: 7, emitidoEn: '2026-10-28T19:45:00.000Z', encabezado: ENCABEZADO },
};

/** Contenido de un QR de pago (formato EMVCo, el que usan los QR de los bancos). */
const QR_DEL_BANCO =
  '00020101021126360014CO.COM.BREB.LLA0112@laesquina5204581253031705802CO5910La Esquina6004Cali6304AB12';

/** El negocio como lo entrega GET /negocios/actual, con cobro por Bre-B. */
const NEGOCIO_CON_BRE_B = {
  id: 'n1',
  nombre: 'La Esquina',
  regimenImpuesto: 'no_responsable',
  llaveBreB: '@laesquina',
  qrBreB: QR_DEL_BANCO,
};

/** El mismo recibo como lo lista GET /recibos. */
const RECIBO_EN_LISTA = {
  id: 'r7',
  pedidoId: 'p1',
  numero: 7,
  emitidoEn: '2026-10-28T19:45:00.000Z',
  pedido: {
    tipo: 'mostrador',
    numero: 16,
    nombreCliente: 'Ana',
    total: '15000',
    estado: 'pagado',
    turno: { cerradoEn: null },
    mesa: null,
    pagos: [{ metodo: 'efectivo' }],
  },
};

const botonConTexto = (/** @type {string} */ texto) =>
  /** @type {HTMLButtonElement | undefined} */ (
    [...document.querySelectorAll('button')].find((boton) => boton.textContent?.includes(texto))
  );

/**
 * @param {string} regimenImpuesto
 * @param {'administrador_zenda' | 'dueno' | 'supervisor' | 'cajero'} [rol]
 */
function sesionDeNegocio(regimenImpuesto, rol = 'dueno') {
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Andrés', email: 'a@x.test', rol };
  sesion.negocio = { id: 'n1', nombre: 'La Esquina', nit: '1020304050', regimenImpuesto };
  return sesion;
}

beforeEach(() => {
  fetchFalso.mockReset();
  document.body.querySelectorAll('[role="dialog"]').forEach((dialogo) => dialogo.remove());
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('recibo de venta', () => {
  it('trae los datos del negocio, el número, quién atendió, los productos, el pago con su cambio y las leyendas', async () => {
    const recibo = await mountSuspended(ReciboDeVenta, { props: { pedido: PEDIDO_COBRADO } });

    const texto = recibo.text();
    expect(texto).toContain('La Esquina');
    expect(texto).toContain('NIT 1020304050');
    expect(texto).toContain('Carrera 2 # 98-22');
    expect(texto).toContain('RECIBO DE VENTA No. 000007');
    expect(texto).toContain('#16 · Ana');
    expect(texto).toContain('Atendió: Camilo Torres');
    expect(texto).toContain('IND Classic Artesanal');
    expect(texto).toContain('Sin cebolla');
    expect(texto).toContain(pesos('15.000'));
    expect(texto).toContain('Cambio');
    expect(texto).toContain(pesos('5.000'));
    expect(texto).toContain('No responsable de IVA ni del impuesto al consumo');
    expect(texto).toContain('Este recibo no es una factura electrónica.');
    expect(texto).toContain('¡Gracias por tu compra!');
  });

  it('lleva el QR de Bre-B del negocio y, debajo, cómo pagar con su llave', async () => {
    const recibo = await mountSuspended(ReciboDeVenta, {
      props: { pedido: PEDIDO_COBRADO, negocio: NEGOCIO_CON_BRE_B },
    });

    const bloque = recibo.find('[data-bloque="bre-b"]');
    expect(bloque.exists()).toBe(true);
    const qr = bloque.find('svg[aria-label="QR para pagar con Bre-B"]');
    expect(qr.exists()).toBe(true);
    expect(bloque.text()).toContain('PAGA CON BRE-B');
    expect(bloque.text()).toContain('Llave: @laesquina');
    // El QR va primero y el texto debajo.
    const titulo = bloque.findAll('p').find((parrafo) => parrafo.text() === 'PAGA CON BRE-B');
    expect(
      qr.element.compareDocumentPosition(/** @type {Node} */ (titulo?.element)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('sin Bre-B configurado (o sin los datos del negocio), sale sin ese bloque', async () => {
    const sinBreB = await mountSuspended(ReciboDeVenta, {
      props: {
        pedido: PEDIDO_COBRADO,
        negocio: { ...NEGOCIO_CON_BRE_B, llaveBreB: null, qrBreB: null },
      },
    });
    const sinNegocio = await mountSuspended(ReciboDeVenta, { props: { pedido: PEDIDO_COBRADO } });

    expect(sinBreB.find('[data-bloque="bre-b"]').exists()).toBe(false);
    expect(sinNegocio.find('[data-bloque="bre-b"]').exists()).toBe(false);
    expect(sinNegocio.text()).toContain('RECIBO DE VENTA No. 000007');
  });

  it('al cobrar, deja imprimir el recibo sin salir de la caja', async () => {
    sesionDeNegocio('no_responsable').usuario = {
      id: 'c1',
      nombre: 'Camilo',
      email: 'c@x.test',
      rol: 'cajero',
    };
    // El entorno de pruebas no tiene diálogo de impresión: se simula.
    const imprimir = vi.fn();
    window.print = imprimir;
    simularBackend(fetchFalso, {
      'GET /pedidos/p1': () => ({ ...PEDIDO_COBRADO, estado: 'abierto', pagos: [], recibo: null }),
      'POST /pedidos/p1/cobrar': () => ({
        pedido: PEDIDO_COBRADO,
        cambio: '0.00',
        advertencias: [],
      }),
      'GET /negocios/actual': () => NEGOCIO_CON_BRE_B,
    });
    await mountSuspended(ModalCobro, { props: { pedidoId: 'p1', abierto: true } });
    await vi.waitFor(() => expect(botonConTexto('Confirmar cobro')?.disabled).toBe(false));

    botonConTexto('Confirmar cobro')?.click();
    await vi.waitFor(() => expect(botonConTexto('Imprimir recibo No. 000007')).toBeDefined());
    botonConTexto('Imprimir recibo No. 000007')?.click();

    await vi.waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    // El que sale al cobrar es el original, con el Bre-B del negocio.
    expect(useImpresionDeRecibo().copia.value).toBe(false);
    expect(useImpresion().documento.value).toMatchObject({
      tipo: 'recibo',
      negocio: { llaveBreB: '@laesquina' },
    });
  });

  it('una reimpresión sale marcada como copia', async () => {
    const original = await mountSuspended(ReciboDeVenta, { props: { pedido: PEDIDO_COBRADO } });
    const copia = await mountSuspended(ReciboDeVenta, {
      props: { pedido: PEDIDO_COBRADO, copia: true },
    });

    expect(original.text()).not.toContain('COPIA');
    expect(copia.text()).toContain('*** COPIA ***');
  });
});

describe('comprobante de una venta hecha sin internet (S7)', () => {
  it('sale como provisional, con el código de la venta y sin número de recibo', async () => {
    const pedido = pedidoDeLaVentaGuardada(
      {
        uuidOffline: '3f9ac21b-0000-4000-8000-000000000001',
        tenantId: 'n1',
        cuerpo: {
          vendidaEn: '2026-11-24T19:05:00.000Z',
          pagos: [{ metodo: 'efectivo', monto: '12500', recibido: '20000' }],
        },
        lineas: [
          {
            id: 'l1',
            productoId: 'p1',
            nombre: 'Arroz Diana 500 g',
            marca: null,
            precio: '3500',
            unidad: 'unidad',
            cantidad: '2',
            pesado: false,
          },
          {
            id: 'l2',
            productoId: 'p2',
            nombre: 'Aceite 1 L',
            marca: null,
            precio: '6000',
            unidad: 'unidad',
            cantidad: '1',
            pesado: false,
          },
        ],
        descuentos: { l2: { descuento: '500', promocion: 'Aceite en oferta' } },
        total: '12500',
        creadaEn: 0,
        estado: 'pendiente',
        error: null,
      },
      { encabezado: encabezadoDelRecibo(ENCABEZADO), atendio: 'Camilo Torres' },
    );

    const recibo = await mountSuspended(ReciboDeVenta, { props: { pedido } });

    const texto = recibo.text();
    expect(texto).toContain('La Esquina');
    expect(texto).toContain('COMPROBANTE PROVISIONAL');
    expect(texto).toContain('Venta sin internet · 3F9A-C21B');
    expect(texto).not.toContain('RECIBO DE VENTA No.');
    expect(texto).toContain('Atendió: Camilo Torres');
    expect(texto).toContain('Aceite en oferta');
    expect(texto).toContain(pesos('12.500'));
    expect(texto).toContain(pesos('7.500'));
    expect(texto).toContain('queda registrada con su número de recibo');
  });
});

describe('últimos recibos', () => {
  it('lista los recibos y reimprime uno como copia', async () => {
    sesionDeNegocio('no_responsable');
    const imprimir = vi.fn();
    window.print = imprimir;
    simularBackend(fetchFalso, {
      'GET /recibos': () => [RECIBO_EN_LISTA],
      'GET /pedidos/p1': () => PEDIDO_COBRADO,
    });
    await mountSuspended(UltimosRecibos, { props: { abierto: true } });

    await vi.waitFor(() => expect(document.body.textContent).toContain('No. 000007'));
    expect(document.body.textContent).toContain('#16 · Ana');
    expect(document.body.textContent).toContain(pesos('15.000'));
    expect(document.body.textContent).toContain('Efectivo');

    botonConTexto('Reimprimir')?.click();

    await vi.waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    const { pedido, copia } = useImpresionDeRecibo();
    expect(pedido.value.recibo.numero).toBe(7);
    expect(copia.value).toBe(true);
  });

  it('si no se pueden traer los datos del negocio, el recibo igual se imprime', async () => {
    sesionDeNegocio('no_responsable');
    const imprimir = vi.fn();
    window.print = imprimir;
    // GET /negocios/actual no responde: el backend simulado lo rechaza.
    simularBackend(fetchFalso, {
      'GET /recibos': () => [RECIBO_EN_LISTA],
      'GET /pedidos/p1': () => PEDIDO_COBRADO,
    });
    await mountSuspended(UltimosRecibos, { props: { abierto: true } });
    await vi.waitFor(() => expect(document.body.textContent).toContain('No. 000007'));

    botonConTexto('Reimprimir')?.click();

    await vi.waitFor(() => expect(imprimir).toHaveBeenCalledTimes(1));
    expect(useImpresion().documento.value).toMatchObject({ tipo: 'recibo', copia: true });
  });

  it('busca un recibo viejo por su número', async () => {
    sesionDeNegocio('no_responsable');
    simularBackend(fetchFalso, {
      'GET /recibos': (opciones) => (opciones.query?.numero ? [] : [RECIBO_EN_LISTA]),
    });
    await mountSuspended(UltimosRecibos, { props: { abierto: true } });
    await vi.waitFor(() => expect(document.body.textContent).toContain('No. 000007'));

    const buscador = /** @type {HTMLInputElement} */ (
      document.querySelector('input[aria-label="Buscar por número de recibo"]')
    );
    buscador.value = '000002';
    buscador.dispatchEvent(new Event('input'));

    await vi.waitFor(() =>
      expect(document.body.textContent).toContain('No encontramos el recibo No. 000002'),
    );
    const [, opciones] = fetchFalso.mock.calls.findLast(([ruta]) => ruta === '/recibos') ?? [];
    expect(opciones.query).toEqual({ numero: 2 });
  });
});

describe('anular una venta desde los últimos recibos (SuperZenda)', () => {
  /** Recibos de un supermercado: uno de este turno, otro de un turno cerrado y uno anulado. */
  const recibosDelSuper = () => [
    { ...RECIBO_EN_LISTA, pedido: { ...RECIBO_EN_LISTA.pedido, turno: { cerradoEn: null } } },
    {
      ...RECIBO_EN_LISTA,
      id: 'r6',
      pedidoId: 'p0',
      numero: 6,
      pedido: { ...RECIBO_EN_LISTA.pedido, turno: { cerradoEn: '2026-10-27T22:00:00.000Z' } },
    },
    {
      ...RECIBO_EN_LISTA,
      id: 'r5',
      pedidoId: 'pa',
      numero: 5,
      pedido: { ...RECIBO_EN_LISTA.pedido, estado: 'anulado', turno: { cerradoEn: null } },
    },
  ];

  const botonesAnular = () =>
    /** @type {HTMLButtonElement[]} */ ([
      ...document.querySelectorAll('button[aria-label^="Anular la venta"]'),
    ]);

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

  it('el supervisor anula una venta de un turno abierto con su motivo, sin PIN', async () => {
    sesionDeNegocio('no_responsable', 'supervisor');
    simularBackend(fetchFalso, {
      'GET /recibos': () => recibosDelSuper(),
      'POST /pedidos/p1/anular': () => ({ ...PEDIDO_COBRADO, estado: 'anulado' }),
    });
    const lista = await montarEnLaApp(UltimosRecibos, { abierto: true, delSupermercado: true });
    await vi.waitFor(() => expect(document.body.textContent).toContain('No. 000007'));

    // Solo se anula la de este turno; la anulada se ve marcada y no se reimprime.
    expect(botonesAnular().map((boton) => boton.getAttribute('aria-label'))).toEqual([
      'Anular la venta del recibo No. 000007',
    ]);
    expect(document.body.textContent).toContain('Anulada');
    expect(document.querySelectorAll('button[aria-label^="Reimprimir"]')).toHaveLength(2);

    botonesAnular()[0]?.click();
    await flushPromises();
    expect(document.body.textContent).toContain('Devuélvele al cliente');
    expect(botonDeLaVentana((texto) => texto === 'Anular venta')?.disabled).toBe(true);
    botonDeLaVentana((texto) => texto === 'Se cobró dos veces')?.click();
    await flushPromises();
    botonDeLaVentana((texto) => texto === 'Anular venta')?.click();
    await flushPromises();

    const [, opciones] =
      fetchFalso.mock.calls.findLast(([ruta]) => ruta === '/pedidos/p1/anular') ?? [];
    expect(opciones.body).toEqual({ motivo: 'Se cobró dos veces' });
    await vi.waitFor(() => expect(botonesAnular()).toHaveLength(0));
    lista.unmount();
  });

  it('una cajera necesita que el supervisor la autorice con su PIN', async () => {
    sesionDeNegocio('no_responsable', 'cajero');
    simularBackend(fetchFalso, {
      'GET /recibos': () => recibosDelSuper(),
      'GET /autorizaciones/quienes-autorizan': () => [
        { id: 'diana', nombre: 'Diana Cárdenas', rol: 'supervisor' },
      ],
      'POST /pedidos/p1/anular': () => ({ ...PEDIDO_COBRADO, estado: 'anulado' }),
    });
    const lista = await montarEnLaApp(UltimosRecibos, { abierto: true, delSupermercado: true });
    await vi.waitFor(() => expect(botonesAnular()).toHaveLength(1));

    botonesAnular()[0]?.click();
    await flushPromises();
    const autorizar = () => botonDeLaVentana((texto) => texto.includes('Autorizar'));
    botonDeLaVentana((texto) => texto === 'Error al cobrar')?.click();
    await flushPromises();
    // Sin el PIN todavía no se puede.
    expect(autorizar()?.disabled).toBe(true);
    for (const digito of ['4', '8', '3', '1']) {
      botonDeLaVentana((texto) => texto === digito)?.click();
      await flushPromises();
    }
    autorizar()?.click();
    await flushPromises();

    const [, opciones] =
      fetchFalso.mock.calls.findLast(([ruta]) => ruta === '/pedidos/p1/anular') ?? [];
    expect(opciones.body).toEqual({
      motivo: 'Error al cobrar',
      supervisorId: 'diana',
      pin: '4831',
    });
    lista.unmount();
  });

  it('sin la opción (un restaurante), los recibos solo se reimprimen', async () => {
    sesionDeNegocio('no_responsable');
    simularBackend(fetchFalso, { 'GET /recibos': () => recibosDelSuper() });
    const lista = await mountSuspended(UltimosRecibos, { props: { abierto: true } });
    await vi.waitFor(() => expect(document.body.textContent).toContain('No. 000007'));

    expect(botonesAnular()).toHaveLength(0);
    lista.unmount();
  });
});

describe('cómo factura el negocio', () => {
  it('pasar a "sin factura electrónica" pide confirmación y actualiza la sesión', async () => {
    const sesion = sesionDeNegocio('responsable_inc', 'administrador_zenda');
    const negocio = { id: 'n1', nombre: 'La Esquina', regimenImpuesto: 'responsable_inc' };
    simularBackend(fetchFalso, {
      'PATCH /negocios/actual': (opciones) => ({
        ...negocio,
        ...opciones.body,
        facturaElectronica: false,
      }),
    });
    const facturacion = await mountSuspended(FacturacionDelNegocio, { props: { negocio } });

    await facturacion.findAll('[role="radio"]')[2]?.trigger('click');
    await facturacion
      .findAll('button')
      .find((b) => b.text().includes('Guardar'))
      ?.trigger('click');
    await vi.waitFor(() => expect(document.body.textContent).toContain('quedarán sin impuesto'));
    botonConTexto('Sí, cambiar')?.click();

    await vi.waitFor(() => expect(facturacion.emitted('guardado')).toHaveLength(1));
    const [, opciones] = fetchFalso.mock.calls.find(([ruta]) => ruta === '/negocios/actual') ?? [];
    expect(opciones.body).toEqual({ regimenImpuesto: 'no_responsable' });
    expect(sesion.negocio?.regimenImpuesto).toBe('no_responsable');
  });

  it('los datos del recibo se guardan; los vacíos se borran', async () => {
    sesionDeNegocio('no_responsable');
    simularBackend(fetchFalso, {
      'PATCH /negocios/actual': (opciones) => ({ id: 'n1', ...opciones.body }),
    });
    const datos = await mountSuspended(DatosDelRecibo, {
      props: { negocio: { id: 'n1', direccion: null, telefono: null, pieRecibo: null } },
    });

    const [direccion, , pie] = datos.findAll('input');
    await direccion?.setValue('Carrera 2 # 98-22');
    await pie?.setValue('¡Gracias por tu compra!');
    await datos.find('form').trigger('submit');

    await vi.waitFor(() => expect(datos.emitted('guardado')).toHaveLength(1));
    const [, opciones] = fetchFalso.mock.calls.find(([ruta]) => ruta === '/negocios/actual') ?? [];
    expect(opciones.body).toEqual({
      direccion: 'Carrera 2 # 98-22',
      telefono: null,
      pieRecibo: '¡Gracias por tu compra!',
    });
  });

  it('sin factura electrónica, un producto no pide impuesto', async () => {
    sesionDeNegocio('no_responsable');

    const formulario = await mountSuspended(FormularioProducto, {
      props: { categorias: [{ id: 'c1', nombre: 'Bebidas', orden: 0 }] },
    });

    expect(formulario.text()).toContain('el negocio no factura electrónicamente');
    expect(formulario.text()).not.toContain('INC 8 %');
  });
});
