// @ts-check
// Pruebas de los puntos por compra de SuperZenda con un backend simulado: el método Puntos solo
// aparece donde se puede usar, y el historial de un cliente.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp } from '#imports';
import { setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PagosDelCobro from '~/components/caja/PagosDelCobro.vue';
import HistorialDePuntos from '~/components/puntos/HistorialDePuntos.vue';
import { formatearPesos } from '~/utils/dinero.js';
import { simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

beforeEach(() => {
  setActivePinia(useNuxtApp().$pinia);
  fetchFalso.mockReset();
});

describe('el método Puntos en el cobro', () => {
  const pagos = [{ metodo: 'efectivo', monto: '20000', recibido: '', referencia: '' }];

  it('no aparece si no se pide (el restaurante)', async () => {
    const pantalla = await mountSuspended(PagosDelCobro, {
      props: { modelValue: pagos, aPagar: '20000' },
    });
    expect(pantalla.findAll('[role="radio"]').map((uno) => uno.text())).not.toContain('Puntos');
  });

  it('aparece en SuperZenda y no pide referencia', async () => {
    const pantalla = await mountSuspended(PagosDelCobro, {
      props: { modelValue: [{ ...pagos[0], metodo: 'puntos' }], aPagar: '20000', conPuntos: true },
    });
    expect(pantalla.findAll('[role="radio"]').map((uno) => uno.text())).toContain('Puntos');
    expect(pantalla.text()).toContain('Se paga con los puntos del cliente');
    expect(pantalla.text()).not.toContain('Referencia');
  });
});

describe('el historial de puntos', () => {
  it('muestra cuántos tiene, lo que valen y cada movimiento con su venta', async () => {
    simularBackend(fetchFalso, {
      'GET /puntos/c1': () => ({
        cliente: {
          id: 'c1',
          nombre: 'Rosa',
          tipoDocumento: 'cc',
          numeroDocumento: '43123456',
          telefono: null,
          puntos: 1250,
          valorEnPesos: '12500.00',
        },
        reglas: { pesosPorPunto: '1000.00', valorDelPunto: '10.00' },
        movimientos: [
          {
            id: 'm1',
            tipo: 'ganados',
            puntos: 87,
            saldo: 1250,
            creadoEn: '2026-11-24T15:00:00.000Z',
            pedido: { id: 'p1', numero: 1288, total: '87300' },
            usuario: { id: 'u1', nombre: 'Camilo' },
          },
        ],
      }),
    });
    const pantalla = await mountSuspended(HistorialDePuntos, { props: { clienteId: 'c1' } });
    await flushPromises();

    expect(pantalla.text()).toContain('1.250 puntos');
    expect(pantalla.text()).toContain(formatearPesos('12500'));
    expect(pantalla.text()).toContain('Ganó con una compra · Venta #1288');
    expect(pantalla.text()).toContain('+87');
  });
});
