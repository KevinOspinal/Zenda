// @ts-check
// Pruebas del fiado de SuperZenda con un backend simulado: el método Fiado solo aparece donde
// se puede fiar, el estado de cuenta con sus movimientos, y el cupo (solo la gerencia lo cambia).
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp } from '#imports';
import { setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PagosDelCobro from '~/components/caja/PagosDelCobro.vue';
import EstadoDeCuenta from '~/components/fiado/EstadoDeCuenta.vue';
import { formatearPesos } from '~/utils/dinero.js';
import { useSesionStore } from '~/stores/sesion.js';
import { simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

const ROSA = {
  id: 'c1',
  nombre: 'Rosa Elena Pérez',
  tipoDocumento: 'cc',
  numeroDocumento: '43123456',
  telefono: null,
  cupoFiado: '300000.00',
  saldoFiado: '20000.00',
  disponible: '280000.00',
};
const MOVIMIENTOS = [
  {
    id: 'm2',
    tipo: 'abono',
    monto: '-10000',
    saldo: '20000',
    metodo: 'efectivo',
    nota: null,
    creadoEn: '2026-11-24T15:00:00.000Z',
    pedido: null,
    usuario: { id: 'u2', nombre: 'Camilo' },
  },
  {
    id: 'm1',
    tipo: 'venta',
    monto: '30000',
    saldo: '30000',
    metodo: null,
    nota: null,
    creadoEn: '2026-11-23T15:00:00.000Z',
    pedido: { id: 'p1', numero: 41, total: '30000' },
    usuario: { id: 'u2', nombre: 'Camilo' },
  },
];

/** @param {string} rol */
function sesionComo(rol) {
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Marta', email: 'marta@elahorro.test', rol };
  sesion.negocio = /** @type {any} */ ({
    id: 'n7',
    nombre: 'El Ahorro',
    tipoNegocio: 'supermercado',
  });
}

/** Botón de la pantalla por su texto. */
function boton(/** @type {any} */ pantalla, /** @type {string} */ texto) {
  return pantalla.findAll('button').find((/** @type {any} */ uno) => uno.text().includes(texto));
}

beforeEach(() => {
  setActivePinia(useNuxtApp().$pinia);
  fetchFalso.mockReset();
});

describe('el método Fiado en el cobro', () => {
  const pagos = [{ metodo: 'efectivo', monto: '20000', recibido: '', referencia: '' }];

  it('no aparece si no se pide (el restaurante)', async () => {
    const pantalla = await mountSuspended(PagosDelCobro, {
      props: { modelValue: pagos, aPagar: '20000' },
    });
    expect(pantalla.findAll('[role="radio"]').map((uno) => uno.text())).not.toContain('Fiado');
  });

  it('aparece en SuperZenda y no pide referencia', async () => {
    const enPantalla = [{ ...pagos[0], metodo: 'fiado' }];
    const pantalla = await mountSuspended(PagosDelCobro, {
      props: { modelValue: enPantalla, aPagar: '20000', conFiado: true },
    });
    expect(pantalla.findAll('[role="radio"]').map((uno) => uno.text())).toContain('Fiado');
    expect(pantalla.text()).toContain('Queda en la cuenta del cliente');
    expect(pantalla.text()).not.toContain('Referencia');
  });
});

describe('el estado de cuenta', () => {
  it('muestra lo que debe y los movimientos con su venta y su método', async () => {
    sesionComo('supervisor');
    simularBackend(fetchFalso, {
      'GET /fiado/c1': () => ({ cliente: ROSA, movimientos: MOVIMIENTOS }),
    });
    const pantalla = await mountSuspended(EstadoDeCuenta, { props: { clienteId: 'c1' } });
    await flushPromises();

    expect(pantalla.text()).toContain(formatearPesos('20000'));
    expect(pantalla.text()).toContain('Venta #41');
    expect(pantalla.text()).toContain('Efectivo');
    // El supervisor la ve, pero el cupo lo cambia la gerencia.
    expect(boton(pantalla, 'Cambiar el cupo')).toBeUndefined();
  });

  it('la gerencia cambia el cupo', async () => {
    sesionComo('dueno');
    simularBackend(fetchFalso, {
      'GET /fiado/c1': () => ({ cliente: ROSA, movimientos: [] }),
      'PATCH /fiado/c1/cupo': (opciones) => ({
        ...ROSA,
        cupoFiado: `${opciones.body.cupo}.00`,
        disponible: '480000.00',
      }),
    });
    const pantalla = await mountSuspended(EstadoDeCuenta, { props: { clienteId: 'c1' } });
    await flushPromises();

    await boton(pantalla, 'Cambiar el cupo').trigger('click');
    await pantalla.find('input').setValue('500000');
    await pantalla.find('form').trigger('submit');
    await flushPromises();

    const llamada = fetchFalso.mock.calls.find(([ruta]) => ruta === '/fiado/c1/cupo');
    expect(llamada?.[1].body).toEqual({ cupo: '500000' });
    expect(pantalla.text()).toContain(formatearPesos('500000'));
    expect(pantalla.emitted('cambio')).toHaveLength(1);
  });
});
