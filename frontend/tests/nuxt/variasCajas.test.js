// @ts-check
// Pruebas de las varias cajas de SuperZenda con un backend simulado: la caja de este equipo (se
// recuerda, es de un negocio, se elige sola o se pregunta), los avisos en vivo de otras cajas,
// los retiros y egresos (con el PIN del supervisor si quien está es un cajero) y la
// administración de las cajas hasta el límite del plan.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp } from '#imports';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdministrarCajas from '~/components/cajas/AdministrarCajas.vue';
import CajaDelEquipo from '~/components/cajas/CajaDelEquipo.vue';
import MovimientoDeCaja from '~/components/cajas/MovimientoDeCaja.vue';
import { useCajaStore } from '~/stores/caja.js';
import { useCajasStore } from '~/stores/cajas.js';
import { useSesionStore } from '~/stores/sesion.js';
import { errorDelApi, simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

const EL_AHORRO = Object.freeze({
  id: 'n7',
  nombre: 'Supermercado El Ahorro',
  nit: '900777888',
  regimenImpuesto: 'no_responsable',
  tipoNegocio: /** @type {const} */ ('supermercado'),
});

/** Turno abierto por una persona, como lo entrega GET /cajas. */
const abiertaPor = (/** @type {string} */ id, /** @type {string} */ nombre) => ({
  id: `t-${id}`,
  abiertoEn: new Date().toISOString(),
  abiertoPor: { id, nombre },
});

const CAJA_1 = Object.freeze({ id: 'c1', nombre: 'Caja 1', activa: true, orden: 0, turno: null });
const CAJA_2 = Object.freeze({ id: 'c2', nombre: 'Caja 2', activa: true, orden: 1, turno: null });

/** El turno de la caja 1 como lo entrega GET /caja/actual: base de 100.000 y 150.000 en efectivo. */
const TURNO_CAJA_1 = Object.freeze({
  id: 't1',
  cajaId: 'c1',
  caja: { id: 'c1', nombre: 'Caja 1' },
  abiertoEn: new Date().toISOString(),
  abiertoPor: { id: 'u1', nombre: 'Camilo' },
  montoInicial: '100000.00',
  resumen: {
    ventasPorMetodo: { efectivo: '150000.00', tarjeta: '0', transferencia: '0', otro: '0' },
    totalCobrado: '150000.00',
    totalVendido: '150000.00',
    propinas: '0',
    retiros: '0',
    egresos: '0',
    aperturasDelCajon: 0,
    efectivoEsperado: '250000.00',
    pedidos: { pagados: 12, abiertos: 0, anulados: 0 },
  },
  movimientos: [],
});

/** Llamadas al backend simulado con su método y su consulta: "GET /caja/actual?cajaId=c1". */
const llamadas = () =>
  fetchFalso.mock.calls.map(([ruta, opciones]) => {
    const consulta = new URLSearchParams(opciones?.query ?? {}).toString();
    return `${opciones?.method ?? 'GET'} ${ruta}${consulta ? `?${consulta}` : ''}`;
  });

/** Cuerpo de la última llamada a una ruta. */
const cuerpoDe = (/** @type {string} */ llamada) =>
  fetchFalso.mock.calls.findLast(
    ([ruta, opciones]) => `${opciones?.method ?? 'GET'} ${ruta}` === llamada,
  )?.[1]?.body;

/** La ventana abierta (la última del documento). */
function ventana() {
  const ventanas = document.querySelectorAll('[role="dialog"]');
  return ventanas[ventanas.length - 1];
}

/** Botón de la ventana abierta cuyo texto cumple la condición. */
function botonDeLaVentana(/** @type {(texto: string) => boolean} */ cumple) {
  return /** @type {HTMLButtonElement | undefined} */ (
    [...(ventana()?.querySelectorAll('button') ?? [])].find((boton) =>
      cumple(boton.textContent?.trim() ?? ''),
    )
  );
}

/** Escribe en un campo de la ventana abierta. */
async function escribir(/** @type {string} */ selector, /** @type {string} */ texto) {
  const campo = /** @type {HTMLInputElement} */ (ventana()?.querySelector(selector));
  campo.value = texto;
  campo.dispatchEvent(new Event('input'));
  await flushPromises();
}

/** @param {import('~/utils/roles.js').Rol} rol */
function sesionEnElSupermercado(rol, id = 'u1', nombre = 'Camilo') {
  const sesion = useSesionStore();
  sesion.usuario = { id, nombre, email: 'camilo@elahorro.test', rol };
  sesion.negocio = { ...EL_AHORRO };
}

describe('la caja de este equipo', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    fetchFalso.mockReset();
  });

  it('se recuerda en el dispositivo, pero solo sirve en su negocio', async () => {
    sesionEnElSupermercado('cajero');
    const caja = useCajaStore();
    expect(caja.faltaElegirCaja).toBe(true);

    caja.elegirCaja({ id: 'c2', nombre: 'Caja 2' });
    expect(caja.cajaDelEquipo).toEqual({ id: 'c2', nombre: 'Caja 2' });
    expect(caja.conLaCaja({ montoInicial: '50000' })).toEqual({
      montoInicial: '50000',
      cajaId: 'c2',
    });
    await flushPromises();
    expect(localStorage.getItem('zenda:caja-del-equipo')).toContain('c2');

    // Con otro negocio en el mismo equipo, hay que elegir de nuevo.
    useSesionStore().negocio = { ...EL_AHORRO, id: 'n8' };
    expect(caja.cajaDelEquipo).toBeNull();
    expect(caja.faltaElegirCaja).toBe(true);
  });

  it('un restaurante tiene una sola caja: no se elige ni se envía', () => {
    const sesion = useSesionStore();
    sesion.negocio = { ...EL_AHORRO, tipoNegocio: 'restaurante' };
    const caja = useCajaStore();
    expect(caja.conVariasCajas).toBe(false);
    expect(caja.faltaElegirCaja).toBe(false);
    expect(caja.conLaCaja({ montoContado: '1000' })).toEqual({ montoContado: '1000' });
  });

  it('si renombran o desactivan la caja del equipo, se pone al día', () => {
    sesionEnElSupermercado('cajero');
    const caja = useCajaStore();
    caja.elegirCaja({ id: 'c1', nombre: 'Caja 1' });

    caja.alCargarCajas([{ ...CAJA_1, nombre: 'Caja rápida' }]);
    expect(caja.cajaDelEquipo?.nombre).toBe('Caja rápida');

    caja.alCargarCajas([{ ...CAJA_1, activa: false }]);
    expect(caja.cajaDelEquipo).toBeNull();
  });

  it('los avisos en vivo de otra caja no cambian la de este equipo', () => {
    sesionEnElSupermercado('cajero');
    const caja = useCajaStore();
    caja.elegirCaja({ id: 'c1', nombre: 'Caja 1' });
    caja.turno = { ...TURNO_CAJA_1 };
    caja.abierta = true;

    caja.alCerrarse({ cajaId: 'c2' });
    expect(caja.turno).not.toBeNull();

    caja.alCerrarse({ cajaId: 'c1' });
    expect(caja.turno).toBeNull();
    expect(caja.abierta).toBe(false);
  });

  it('el turno se pide de la caja del equipo; si la abrió otra persona, se dice quién', async () => {
    sesionEnElSupermercado('cajero');
    simularBackend(fetchFalso, {
      'GET /caja/actual': () => {
        const error = errorDelApi(403, 'CAJA_DE_OTRA_PERSONA');
        error.data.error.message =
          'Caja 1 la abrió Diana Cárdenas: solo esa persona o un supervisor la puede usar';
        throw error;
      },
    });
    const caja = useCajaStore();
    caja.elegirCaja({ id: 'c1', nombre: 'Caja 1' });

    await caja.cargarTurno();

    expect(llamadas()).toEqual(['GET /caja/actual?cajaId=c1']);
    expect(caja.turno).toBeNull();
    expect(caja.estadoTurno).toBe('listo');
    expect(caja.deOtraPersona).toContain('Diana Cárdenas');
  });
});

describe('elegir la caja del equipo', () => {
  beforeEach(() => {
    // Los componentes usan el Pinia de la app: se limpia lo de la prueba anterior.
    setActivePinia(useNuxtApp().$pinia);
    localStorage.clear();
    fetchFalso.mockReset();
    useCajaStore().cambiarDeCaja();
    const cajas = useCajasStore();
    cajas.lista = [];
    cajas.estado = 'sin_cargar';
  });

  it('con una sola caja activa, se elige sola y se trae su turno', async () => {
    sesionEnElSupermercado('cajero');
    simularBackend(fetchFalso, {
      'GET /cajas': () => ({ cajas: [{ ...CAJA_1 }], limite: 2, activas: 1 }),
      'GET /caja/actual': () => {
        throw errorDelApi(409, 'SIN_TURNO_ABIERTO');
      },
    });

    const pantalla = await mountSuspended(CajaDelEquipo);
    await flushPromises();

    expect(useCajaStore().cajaId).toBe('c1');
    expect(llamadas()).toContain('GET /caja/actual?cajaId=c1');
    expect(pantalla.text()).toContain('Abre Caja 1 para empezar a vender');
    pantalla.unmount();
  });

  it('con varias, se pregunta; un cajero no puede elegir la que abrió otra persona', async () => {
    sesionEnElSupermercado('cajero');
    simularBackend(fetchFalso, {
      'GET /cajas': () => ({
        cajas: [{ ...CAJA_1, turno: abiertaPor('diana', 'Diana Cárdenas') }, { ...CAJA_2 }],
        limite: 4,
        activas: 2,
      }),
      'GET /caja/actual': () => {
        throw errorDelApi(409, 'SIN_TURNO_ABIERTO');
      },
    });

    const pantalla = await mountSuspended(CajaDelEquipo);
    await flushPromises();

    expect(pantalla.text()).toContain('¿Qué caja es este equipo?');
    const [ocupada, libre] = pantalla.findAll('ul button');
    expect(ocupada?.text()).toContain('La abrió Diana Cárdenas');
    expect(ocupada?.attributes('disabled')).toBeDefined();

    await libre?.trigger('click');
    await flushPromises();

    expect(useCajaStore().cajaId).toBe('c2');
    expect(llamadas()).toContain('GET /caja/actual?cajaId=c2');
    expect(pantalla.text()).toContain('Abre Caja 2 para empezar a vender');
    pantalla.unmount();
  });

  it('la caja que la persona ya tiene abierta se elige sola', async () => {
    sesionEnElSupermercado('cajero');
    simularBackend(fetchFalso, {
      'GET /cajas': () => ({
        cajas: [{ ...CAJA_1 }, { ...CAJA_2, turno: abiertaPor('u1', 'Camilo') }],
        limite: 4,
        activas: 2,
      }),
      'GET /caja/actual': () => ({
        ...TURNO_CAJA_1,
        cajaId: 'c2',
        caja: { id: 'c2', nombre: 'Caja 2' },
      }),
    });

    const pantalla = await mountSuspended(CajaDelEquipo, {
      slots: { default: () => 'La caja rápida' },
    });
    await flushPromises();

    expect(useCajaStore().cajaId).toBe('c2');
    expect(pantalla.text()).toContain('La caja rápida');
    pantalla.unmount();
  });
});

describe('retiros y egresos', () => {
  beforeEach(() => {
    setActivePinia(useNuxtApp().$pinia);
    localStorage.clear();
    fetchFalso.mockReset();
    window.print = vi.fn();
  });

  /** La caja 1 abierta en este equipo, con 250.000 en el cajón. */
  function cajaAbierta() {
    const caja = useCajaStore();
    caja.elegirCaja({ id: 'c1', nombre: 'Caja 1' });
    caja.turno = structuredClone(TURNO_CAJA_1);
    caja.estadoTurno = 'listo';
    return caja;
  }

  it('un cajero saca todo menos la base con el PIN del supervisor, y sale el comprobante', async () => {
    sesionEnElSupermercado('cajero');
    cajaAbierta();
    simularBackend(fetchFalso, {
      'GET /autorizaciones/quienes-autorizan': () => [
        { id: 'diana', nombre: 'Diana Cárdenas', rol: 'supervisor' },
      ],
      'POST /caja/movimientos': () => ({
        id: 'm1',
        tipo: 'retiro',
        monto: '150000.00',
        motivo: null,
        creadoEn: new Date().toISOString(),
        hechoPor: { id: 'u1', nombre: 'Camilo' },
        autorizadoPor: { id: 'diana', nombre: 'Diana Cárdenas' },
      }),
      'GET /caja/actual': () => structuredClone(TURNO_CAJA_1),
    });
    const modal = await mountSuspended(MovimientoDeCaja, {
      props: { tipo: 'retiro', abierto: false },
    });
    await modal.setProps({ abierto: true });
    await flushPromises();

    botonDeLaVentana((texto) => texto.endsWith('y dejar la base'))?.click();
    await flushPromises();
    for (const digito of ['4', '8', '3', '1']) {
      botonDeLaVentana((texto) => texto === digito)?.click();
      await flushPromises();
    }
    botonDeLaVentana((texto) => texto.startsWith('Autorizar'))?.click();
    await flushPromises();

    expect(cuerpoDe('POST /caja/movimientos')).toEqual({
      cajaId: 'c1',
      tipo: 'retiro',
      monto: '150000',
      supervisorId: 'diana',
      pin: '4831',
    });
    expect(modal.emitted('registrado')).toHaveLength(1);
    // El resumen del turno se pone al día y el comprobante se imprime (abre el cajón).
    expect(llamadas()).toContain('GET /caja/actual?cajaId=c1');
    expect(window.print).toHaveBeenCalledOnce();
    modal.unmount();
  });

  it('no se saca más de lo que hay en el cajón, y un egreso dice en qué se gastó', async () => {
    sesionEnElSupermercado('supervisor', 'diana', 'Diana Cárdenas');
    cajaAbierta();
    simularBackend(fetchFalso, {
      'POST /caja/movimientos': () => ({
        id: 'm2',
        tipo: 'egreso',
        monto: '20000.00',
        motivo: 'Pago del hielo',
        creadoEn: new Date().toISOString(),
        hechoPor: { id: 'diana', nombre: 'Diana Cárdenas' },
        autorizadoPor: { id: 'diana', nombre: 'Diana Cárdenas' },
      }),
      'GET /caja/actual': () => structuredClone(TURNO_CAJA_1),
    });
    const modal = await mountSuspended(MovimientoDeCaja, {
      props: { tipo: 'egreso', abierto: false },
    });
    await modal.setProps({ abierto: true });
    await flushPromises();
    const registrar = () => botonDeLaVentana((texto) => texto === 'Registrar el egreso');

    await escribir('input[aria-label="Cuánto"]', '300000');
    expect(ventana()?.textContent).toContain('no se puede sacar más');
    expect(registrar()?.disabled).toBe(true);

    await escribir('input[aria-label="Cuánto"]', '20000');
    expect(registrar()?.disabled).toBe(true); // falta en qué se gastó
    await escribir('input[placeholder="Pago del hielo"]', 'Pago del hielo');
    expect(registrar()?.disabled).toBe(false);

    registrar()?.click();
    await flushPromises();

    // El supervisor lo autoriza él mismo: sin PIN.
    expect(cuerpoDe('POST /caja/movimientos')).toEqual({
      cajaId: 'c1',
      tipo: 'egreso',
      monto: '20000',
      motivo: 'Pago del hielo',
    });
    modal.unmount();
  });
});

describe('administrar las cajas', () => {
  beforeEach(() => {
    setActivePinia(useNuxtApp().$pinia);
    fetchFalso.mockReset();
    const cajas = useCajasStore();
    cajas.lista = [];
    cajas.estado = 'sin_cargar';
  });

  it('en el límite del plan no se agregan más, y una caja abierta no se desactiva', async () => {
    sesionEnElSupermercado('dueno');
    let cajasDelNegocio = [{ ...CAJA_1, turno: abiertaPor('u9', 'Camilo') }, { ...CAJA_2 }];
    simularBackend(fetchFalso, {
      'GET /cajas': () => ({ cajas: cajasDelNegocio, limite: 2, activas: 2 }),
      'PATCH /cajas/c2': () => {
        cajasDelNegocio = [cajasDelNegocio[0], { ...CAJA_2, activa: false }];
        return { ...CAJA_2, activa: false };
      },
    });

    const pantalla = await mountSuspended(AdministrarCajas);
    await flushPromises();

    expect(pantalla.text()).toContain('2 de 2 cajas activas');
    expect(pantalla.text()).toContain('Tu plan permite 2 cajas activas');
    const agregar = pantalla.findAll('button').find((boton) => boton.text() === 'Agregar caja');
    expect(agregar?.attributes('disabled')).toBeDefined();

    const [abierta, cerrada] = pantalla.findAll('button[role="switch"]');
    expect(abierta?.attributes('disabled')).toBeDefined();

    await cerrada?.trigger('click');
    await flushPromises();

    expect(cuerpoDe('PATCH /cajas/c2')).toEqual({ activa: false });
    expect(pantalla.text()).toContain('1 de 2 cajas activas');
    pantalla.unmount();
  });

  it('una caja nueva toma el siguiente nombre si no se escribe otro', async () => {
    sesionEnElSupermercado('administrador');
    simularBackend(fetchFalso, {
      'GET /cajas': () => ({ cajas: [{ ...CAJA_1 }], limite: 4, activas: 1 }),
      'POST /cajas': () => ({ ...CAJA_2 }),
    });

    const pantalla = await mountSuspended(AdministrarCajas);
    await flushPromises();
    await pantalla.find('form:last-of-type').trigger('submit');
    await flushPromises();

    expect(cuerpoDe('POST /cajas')).toEqual({ nombre: 'Caja 2' });
    pantalla.unmount();
  });
});
