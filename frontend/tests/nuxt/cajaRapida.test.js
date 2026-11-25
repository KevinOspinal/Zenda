// @ts-check
// Pruebas de la caja rápida de SuperZenda con un backend simulado: escanear (con "3*", con la
// etiqueta de la balanza, lo que se pesa en la caja), las ventas en espera, el cobro de una vez
// (sin internet se guarda en el equipo y se envía después, sin duplicar; con los precios al día
// si cambiaron) y la autorización con el PIN del supervisor.
import 'fake-indexeddb/auto';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp } from '#imports';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AutorizarEnCaja from '~/components/ventaRapida/AutorizarEnCaja.vue';
import { baseLocal } from '~/offline/base.js';
import { guardarCatalogo, leerDato } from '~/offline/catalogo.js';
import { useCajaStore } from '~/stores/caja.js';
import { useCajaSinConexionStore } from '~/stores/cajaSinConexion.js';
import { useSesionStore } from '~/stores/sesion.js';
import { useVentaRapidaStore } from '~/stores/ventaRapida.js';
import { errorDeRed, errorDelApi, simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

const EL_AHORRO = Object.freeze({
  id: 'n7',
  nombre: 'Supermercado El Ahorro',
  nit: '900777888',
  regimenImpuesto: 'no_responsable',
  tipoNegocio: /** @type {const} */ ('supermercado'),
});

const LECHE = Object.freeze({
  id: 'leche',
  nombre: 'Leche entera 1 L',
  marca: 'Alpina',
  precio: '4200',
  unidad: 'unidad',
  activo: true,
});
const TOMATE = Object.freeze({
  id: 'tomate',
  nombre: 'Tomate chonto',
  marca: null,
  precio: '4800',
  unidad: 'kilogramo',
  activo: true,
});

/**
 * Llamadas al backend simulado con su método: "GET /productos/codigo/7702".
 * @returns {string[]}
 */
const llamadas = () =>
  fetchFalso.mock.calls.map(([ruta, opciones]) => `${opciones?.method ?? 'GET'} ${ruta}`);

/** Cuerpo de la última llamada a una ruta. */
const cuerpoDe = (/** @type {string} */ llamada) =>
  fetchFalso.mock.calls.findLast(
    ([ruta, opciones]) => `${opciones?.method ?? 'GET'} ${ruta}` === llamada,
  )?.[1]?.body;

/**
 * Botón de la ventana abierta (la última: las de pruebas anteriores pueden seguir en el
 * documento mientras se cierran) cuyo texto cumple la condición.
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

/** @param {'cajero' | 'supervisor'} rol */
function sesionEnElSupermercado(rol) {
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Camilo', email: 'camilo@elahorro.test', rol };
  sesion.negocio = { ...EL_AHORRO };
}

/** Productos por código: la leche, el tomate y una etiqueta de la balanza con 1,250 kg. */
const PRODUCTOS_POR_CODIGO = {
  'GET /productos/codigo/7702001': () => ({ ...LECHE }),
  'GET /productos/codigo/4011': () => ({ ...TOMATE }),
  'GET /productos/codigo/2000011012500': () => ({ ...TOMATE, cantidadEtiqueta: '1.250' }),
};

describe('la venta mientras se escanea', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    fetchFalso.mockReset();
    sesionEnElSupermercado('cajero');
  });

  it('escanear agrega el producto y el mismo código otra vez suma sin volver a preguntar', async () => {
    simularBackend(fetchFalso, PRODUCTOS_POR_CODIGO);
    const venta = useVentaRapidaStore();
    venta.prepararParaElNegocio();

    expect(await venta.escanear('7702001')).toMatchObject({ tipo: 'agregado' });
    await venta.escanear('7702001');

    expect(venta.lineas).toHaveLength(1);
    expect(venta.lineas[0]).toMatchObject({ productoId: 'leche', cantidad: '2' });
    expect(venta.total.toFixed(0)).toBe('8400');
    // El segundo escaneo salió del producto recordado: al instante, sin el API.
    expect(llamadas()).toEqual(['GET /productos/codigo/7702001']);
  });

  it('"3*" antes del código son tres unidades, también si se escribe antes y se escanea después', async () => {
    simularBackend(fetchFalso, PRODUCTOS_POR_CODIGO);
    const venta = useVentaRapidaStore();

    await venta.escanear('3*7702001');
    expect(await venta.escanear('2*')).toEqual({ tipo: 'cantidad', cantidad: '2' });
    expect(venta.cantidadPendiente).toBe('2');
    await venta.escanear('7702001');

    expect(venta.lineas[0]?.cantidad).toBe('5');
    expect(venta.cantidadPendiente).toBeNull();
  });

  it('la etiqueta de la balanza trae el peso; cada bolsa pesada va en su línea', async () => {
    simularBackend(fetchFalso, PRODUCTOS_POR_CODIGO);
    const venta = useVentaRapidaStore();

    await venta.escanear('2000011012500');
    await venta.escanear('2000011012500');

    expect(venta.lineas.map((linea) => [linea.cantidad, linea.pesado])).toEqual([
      ['1.25', true],
      ['1.25', true],
    ]);
    expect(venta.total.toFixed(0)).toBe('12000');
    expect(venta.articulos).toBe(2);
  });

  it('lo que se pesa y llega sin peso se pesa en la caja', async () => {
    simularBackend(fetchFalso, PRODUCTOS_POR_CODIGO);
    const venta = useVentaRapidaStore();

    expect(await venta.escanear('4011')).toMatchObject({
      tipo: 'pesar',
      producto: { id: 'tomate' },
    });
    expect(venta.lineas).toHaveLength(0);
    venta.agregarProducto(TOMATE, { cantidad: '0.5', pesado: true });
    expect(venta.total.toFixed(0)).toBe('2400');
  });

  it('un código que no existe o un producto no disponible no se agregan', async () => {
    simularBackend(fetchFalso, {
      'GET /productos/codigo/999': () => {
        throw errorDelApi(404, 'PRODUCTO_NO_ENCONTRADO');
      },
      'GET /productos/codigo/555': () => ({ ...LECHE, id: 'agotada', activo: false }),
    });
    const venta = useVentaRapidaStore();

    expect(await venta.escanear('3*999')).toEqual({
      tipo: 'error',
      mensaje: 'mensaje técnico de PRODUCTO_NO_ENCONTRADO',
    });
    // La cantidad era para ese código: no pasa al siguiente.
    expect(venta.cantidadPendiente).toBeNull();
    expect(await venta.escanear('555')).toMatchObject({ tipo: 'error' });
    expect(await venta.escanear('abc def')).toMatchObject({ tipo: 'error' });
    expect(venta.lineas).toHaveLength(0);
  });

  it('se guarda en el dispositivo, pero si en la caja entra otro negocio empieza limpia', async () => {
    simularBackend(fetchFalso, PRODUCTOS_POR_CODIGO);
    const venta = useVentaRapidaStore();
    venta.prepararParaElNegocio();
    await venta.escanear('7702001');
    await flushPromises();
    expect(localStorage.getItem('zenda:venta-rapida')).toContain('leche');

    useSesionStore().negocio = { ...EL_AHORRO, id: 'otro' };
    venta.prepararParaElNegocio();
    expect(venta.lineas).toHaveLength(0);
  });
});

describe('ventas en espera', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    fetchFalso.mockReset();
    sesionEnElSupermercado('cajero');
  });

  it('se guarda la venta, se atiende otra y se sigue con la primera tal cual', () => {
    const venta = useVentaRapidaStore();
    venta.agregarProducto(LECHE, { cantidad: '2', pesado: false });
    const uuidPrimera = venta.uuidVenta;

    expect(venta.ponerEnEspera()).toBeNull();
    expect(venta.vacia).toBe(true);
    expect(venta.uuidVenta).not.toBe(uuidPrimera);

    // El siguiente cliente lleva un tomate; luego vuelve el primero y se cambian de lugar.
    venta.agregarProducto(TOMATE, { cantidad: '1', pesado: true });
    expect(venta.recuperarDeEspera(uuidPrimera)).toBeNull();

    expect(venta.uuidVenta).toBe(uuidPrimera);
    expect(venta.lineas.map((linea) => linea.productoId)).toEqual(['leche']);
    expect(venta.enEspera.map((espera) => espera.lineas[0]?.productoId)).toEqual(['tomate']);
  });

  it('una venta vacía no se guarda y caben máximo 5', () => {
    const venta = useVentaRapidaStore();
    expect(venta.ponerEnEspera()).toMatch(/vacía/);

    for (let numero = 0; numero < 5; numero += 1) {
      venta.agregarProducto(LECHE, { cantidad: '1', pesado: false });
      expect(venta.ponerEnEspera()).toBeNull();
    }
    venta.agregarProducto(LECHE, { cantidad: '1', pesado: false });
    expect(venta.ponerEnEspera()).toMatch(/5 ventas en espera/);
  });
});

describe('cobrar de una vez', () => {
  beforeEach(async () => {
    setActivePinia(createPinia());
    localStorage.clear();
    await Promise.all(baseLocal().tables.map((tabla) => tabla.clear()));
    fetchFalso.mockReset();
    sesionEnElSupermercado('cajero');
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('manda la venta completa con su uuid y el total que vio el cliente; luego empieza otra', async () => {
    simularBackend(fetchFalso, {
      'POST /ventas': () => ({
        pedido: { id: 'p1', estado: 'pagado' },
        cambio: '1600.00',
        advertencias: [],
        repetida: false,
      }),
    });
    // La venta es de la caja de este equipo.
    useCajaStore().elegirCaja({ id: 'c2', nombre: 'Caja 2' });
    const venta = useVentaRapidaStore();
    venta.agregarProducto(LECHE, { cantidad: '2', pesado: false });
    venta.agregarProducto(TOMATE, { cantidad: '1.25', pesado: true });
    const uuid = venta.uuidVenta;

    const respuesta = await venta.cobrar({
      pagos: [{ metodo: 'efectivo', monto: '14400', recibido: '16000' }],
    });

    expect(cuerpoDe('POST /ventas')).toEqual({
      cajaId: 'c2',
      uuidOffline: uuid,
      items: [
        { productoId: 'leche', cantidad: '2' },
        { productoId: 'tomate', cantidad: '1.25' },
      ],
      totalEsperado: '14400',
      pagos: [{ metodo: 'efectivo', monto: '14400', recibido: '16000' }],
    });
    expect(respuesta.cambio).toBe('1600.00');
    expect(venta.vacia).toBe(true);
    expect(venta.uuidVenta).not.toBe(uuid);
  });

  it('con promociones, el total ya trae el descuento y es el que se manda al cobrar', async () => {
    useSesionStore().negocio = { ...EL_AHORRO, modulos: ['promociones'] };
    simularBackend(fetchFalso, {
      'GET /promociones/hoy': () => [
        {
          id: 'pr1',
          productoId: 'leche',
          nombre: 'Leche 3x2',
          tipo: 'lleve_pague',
          porcentaje: null,
          lleve: 3,
          pague: 2,
          cantidadMinima: null,
          precioPromocion: null,
        },
      ],
      'POST /ventas': () => ({ pedido: { id: 'p1' }, cambio: '0', advertencias: [] }),
    });
    useCajaStore().elegirCaja({ id: 'c2', nombre: 'Caja 2' });
    const venta = useVentaRapidaStore();
    await venta.cargarPromociones();
    venta.agregarProducto(LECHE, { cantidad: '3', pesado: false });

    // 3 × 4200 = 12600, una gratis: 8400.
    expect(venta.total.toString()).toBe('8400');
    expect(venta.ahorro.toString()).toBe('4200');
    expect(venta.descuentos.get(venta.lineas[0]?.id ?? '')?.promocion.nombre).toBe('Leche 3x2');

    await venta.cobrar({ pagos: [{ metodo: 'efectivo', monto: '8400' }] });
    expect(cuerpoDe('POST /ventas')?.totalEsperado).toBe('8400');
  });

  it('sin el módulo de promociones, la caja no las pide', async () => {
    useSesionStore().negocio = { ...EL_AHORRO, modulos: ['inventario'] };
    simularBackend(fetchFalso, {});
    await useVentaRapidaStore().cargarPromociones();
    expect(llamadas()).not.toContain('GET /promociones/hoy');
  });

  it('sin señal, la venta se guarda en el equipo y se envía sola después, con el mismo uuid', async () => {
    let conSenal = false;
    simularBackend(fetchFalso, {
      'POST /ventas': () => {
        if (!conSenal) throw errorDeRed();
        return { pedido: { id: 'p1' }, cambio: '800.00', advertencias: [], repetida: false };
      },
    });
    useCajaStore().elegirCaja({ id: 'c2', nombre: 'Caja 2' });
    const venta = useVentaRapidaStore();
    const cajaSinConexion = useCajaSinConexionStore();
    venta.agregarProducto(LECHE, { cantidad: '1', pesado: false });
    const uuid = venta.uuidVenta;

    const resultado = await venta.cobrar({
      pagos: [{ metodo: 'efectivo', monto: '4200', recibido: '5000' }],
    });

    // Se le da el cambio y la caja sigue con la venta siguiente.
    expect(resultado).toMatchObject({ sinConexion: true, cambio: '800.00', pedido: null });
    expect(venta.vacia).toBe(true);
    expect(cajaSinConexion.sinConexion).toBe(true);
    expect(cajaSinConexion.ventas.map((guardada) => guardada.uuidOffline)).toEqual([uuid]);

    // La siguiente, sin señal, se guarda de una vez (sin hacer esperar a quien cobra).
    venta.agregarProducto(LECHE, { cantidad: '1', pesado: false });
    await venta.cobrar({ pagos: [{ metodo: 'tarjeta', monto: '4200' }] });
    expect(llamadas().filter((llamada) => llamada === 'POST /ventas')).toHaveLength(1);

    // Vuelve la señal: se envían en orden, con la hora en que se vendieron.
    conSenal = true;
    await cajaSinConexion.enviarPendientes();
    const enviadas = fetchFalso.mock.calls
      .filter(([ruta, opciones]) => ruta === '/ventas' && opciones?.method === 'POST')
      .map(([, opciones]) => opciones.body);
    expect(enviadas.map((cuerpo) => cuerpo.uuidOffline).slice(0, 2)).toEqual([uuid, uuid]);
    expect(enviadas[1]?.vendidaEn).toEqual(expect.any(String));
    expect(cajaSinConexion.ventas).toEqual([]);
    expect(cajaSinConexion.sinSenal).toBe(false);
  });

  it('sin señal, la caja usa el último turno que trajo en este equipo (solo de quien lo abrió)', async () => {
    let conSenal = true;
    simularBackend(fetchFalso, {
      'GET /caja/actual': () => {
        if (!conSenal) throw errorDeRed();
        return { id: 't1', abiertoPor: { id: 'u1', nombre: 'Camilo' } };
      },
    });
    useCajaStore().elegirCaja({ id: 'c1', nombre: 'Caja 1' });
    await useCajaStore().cargarTurno();
    await vi.waitFor(async () => expect(await leerDato(EL_AHORRO.id, 'turno:c1')).toBeTruthy());

    // Se abre la app otra vez, sin señal.
    conSenal = false;
    setActivePinia(createPinia());
    sesionEnElSupermercado('cajero');
    const caja = useCajaStore();
    await caja.cargarTurno();
    expect(caja.estadoTurno).toBe('listo');
    expect(caja.turno?.id).toBe('t1');

    // Otra persona en el mismo equipo no usa ese turno.
    setActivePinia(createPinia());
    sesionEnElSupermercado('cajero');
    useSesionStore().usuario = {
      id: 'u2',
      nombre: 'Ana',
      email: 'ana@elahorro.test',
      rol: 'cajero',
    };
    const otra = useCajaStore();
    await otra.cargarTurno();
    expect(otra.estadoTurno).toBe('error');
    expect(otra.turno).toBeNull();
  });

  it('si el API no recibe una venta guardada, queda con el motivo y no se borra', async () => {
    let conSenal = false;
    simularBackend(fetchFalso, {
      'POST /ventas': () => {
        if (!conSenal) throw errorDeRed();
        throw errorDelApi(409, 'CAJA_CERRADA');
      },
    });
    const venta = useVentaRapidaStore();
    const cajaSinConexion = useCajaSinConexionStore();
    venta.agregarProducto(LECHE, { cantidad: '1', pesado: false });
    await venta.cobrar({ pagos: [{ metodo: 'tarjeta', monto: '4200' }] });

    conSenal = true;
    await cajaSinConexion.enviarPendientes();

    expect(cajaSinConexion.conProblema).toHaveLength(1);
    expect(cajaSinConexion.conProblema[0]?.error?.codigo).toBe('CAJA_CERRADA');
    // Y la caja no se cierra hasta resolverla.
    await expect(useCajaStore().cerrar('0')).rejects.toMatchObject({
      codigo: 'VENTAS_SIN_ENVIAR',
    });
  });

  it('sin señal, el escaneo busca en el catálogo del equipo', async () => {
    await guardarCatalogo('n7', [{ ...LECHE, codigos: ['7702001'], plu: null }]);
    simularBackend(fetchFalso, {
      'GET /productos/codigo/7702001': () => {
        throw errorDeRed();
      },
    });
    const venta = useVentaRapidaStore();

    expect(await venta.escanear('7702001')).toMatchObject({ tipo: 'agregado' });
    // Ya sin señal, el siguiente no se pide al API.
    expect(await venta.escanear('7702001')).toMatchObject({ tipo: 'agregado' });
    expect(
      llamadas().filter((llamada) => llamada.startsWith('GET /productos/codigo')),
    ).toHaveLength(1);
    expect(await venta.escanear('999')).toMatchObject({
      tipo: 'error',
      mensaje: expect.stringContaining('no está en el catálogo de este equipo'),
    });
  });

  it('si un precio cambió, no cobra: pone los precios al día y dice cuáles cambiaron', async () => {
    simularBackend(fetchFalso, {
      'POST /ventas': () => {
        throw errorDelApi(409, 'TOTAL_CAMBIO');
      },
      'GET /productos/leche': () => ({ ...LECHE, precio: '4500' }),
      'GET /productos/tomate': () => ({ ...TOMATE }),
    });
    const venta = useVentaRapidaStore();
    venta.agregarProducto(LECHE, { cantidad: '2', pesado: false });
    venta.agregarProducto(TOMATE, { cantidad: '1', pesado: true });
    const uuid = venta.uuidVenta;

    await expect(
      venta.cobrar({ pagos: [{ metodo: 'tarjeta', monto: '13200' }] }),
    ).rejects.toMatchObject({ codigo: 'TOTAL_CAMBIO' });

    expect(venta.total.toFixed(0)).toBe('13800');
    expect(venta.preciosQueCambiaron).toEqual([
      { nombre: 'Leche entera 1 L', antes: '4200', ahora: '4500' },
    ]);
    // La misma venta, para cobrarla con el total nuevo.
    expect(venta.uuidVenta).toBe(uuid);
  });
});

describe('autorizar en la caja', () => {
  beforeEach(() => {
    // Los componentes usan el Pinia de la app (las pruebas de arriba usaron uno propio).
    setActivePinia(useNuxtApp().$pinia);
    fetchFalso.mockReset();
  });

  const props = {
    abierto: true,
    accion: /** @type {const} */ ('quitar_producto'),
    productos: [{ productoId: 'leche', cantidad: '1' }],
    descripcion: 'Quitar 1 × Leche entera 1 L',
  };

  it('un cajero elige quién autoriza y escribe su PIN en el teclado', async () => {
    sesionEnElSupermercado('cajero');
    simularBackend(fetchFalso, {
      'GET /autorizaciones/quienes-autorizan': () => [
        { id: 'diana', nombre: 'Diana Cárdenas', rol: 'supervisor' },
      ],
      'POST /autorizaciones': () => ({ autorizadoPor: { id: 'diana', nombre: 'Diana Cárdenas' } }),
    });
    const ventana = await mountSuspended(AutorizarEnCaja, { props: { ...props, abierto: false } });
    await ventana.setProps({ abierto: true });
    await flushPromises();

    expect(document.body.textContent).toContain('Diana Cárdenas');
    for (const digito of ['4', '8', '3', '1']) {
      botonDeLaVentana((texto) => texto === digito)?.click();
      await flushPromises();
    }
    botonDeLaVentana((texto) => texto.includes('Autorizar'))?.click();
    await flushPromises();

    // Con uno solo que autoriza, ya queda elegido.
    expect(cuerpoDe('POST /autorizaciones')).toEqual({
      accion: 'quitar_producto',
      productos: [{ productoId: 'leche', cantidad: '1' }],
      supervisorId: 'diana',
      pin: '4831',
    });
    expect(ventana.emitted('autorizado')?.[0]).toEqual([{ id: 'diana', nombre: 'Diana Cárdenas' }]);
    ventana.unmount();
  });

  it('un PIN equivocado muestra cuántos intentos quedan y se escribe de nuevo', async () => {
    sesionEnElSupermercado('cajero');
    simularBackend(fetchFalso, {
      'GET /autorizaciones/quienes-autorizan': () => [
        { id: 'diana', nombre: 'Diana Cárdenas', rol: 'supervisor' },
      ],
      'POST /autorizaciones': () => {
        const error = errorDelApi(422, 'PIN_INCORRECTO');
        error.data.error.message = 'El PIN no es correcto. Quedan 4 intentos.';
        throw error;
      },
    });
    const ventana = await mountSuspended(AutorizarEnCaja, { props: { ...props, abierto: false } });
    await ventana.setProps({ abierto: true });
    await flushPromises();

    const campos = document.querySelectorAll('input[aria-label="PIN"]');
    const campo = /** @type {HTMLInputElement} */ (campos[campos.length - 1]);
    campo.value = '1111';
    campo.dispatchEvent(new Event('input'));
    campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flushPromises();

    expect(document.body.textContent).toContain('Quedan 4 intentos');
    expect(ventana.emitted('autorizado')).toBeUndefined();
    ventana.unmount();
  });

  it('un supervisor lo autoriza él mismo: sin PIN, y queda en la auditoría a su nombre', async () => {
    sesionEnElSupermercado('supervisor');
    simularBackend(fetchFalso, {
      'POST /autorizaciones': () => ({ autorizadoPor: { id: 'u1', nombre: 'Camilo' } }),
    });
    const ventana = await mountSuspended(AutorizarEnCaja, { props: { ...props, abierto: false } });
    await ventana.setProps({ abierto: true });
    await flushPromises();

    botonDeLaVentana((texto) => texto === 'Quitar')?.click();
    await flushPromises();

    expect(llamadas()).toEqual(['POST /autorizaciones']);
    expect(cuerpoDe('POST /autorizaciones')).toEqual({
      accion: 'quitar_producto',
      productos: [{ productoId: 'leche', cantidad: '1' }],
    });
    expect(ventana.emitted('autorizado')).toHaveLength(1);
    ventana.unmount();
  });
});
