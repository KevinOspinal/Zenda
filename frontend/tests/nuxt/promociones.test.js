// @ts-check
// Pruebas del formulario de promociones con un backend simulado: en un restaurante se eligen
// los días y la franja (la hora feliz) y se mandan al API; en SuperZenda no aparecen.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp } from '#imports';
import { setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FormularioPromocion from '~/components/promociones/FormularioPromocion.vue';
import { simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

/** Una promoción guardada de un restaurante, como la manda GET /promociones. */
const HORA_FELIZ = Object.freeze({
  id: 'p1',
  producto: { id: 'cerveza', nombre: 'Cerveza', precio: '8000.00', unidad: 'unidad' },
  nombre: 'Cerveza 2x1',
  tipo: 'lleve_pague',
  porcentaje: null,
  lleve: 2,
  pague: 1,
  cantidadMinima: null,
  precioPromocion: null,
  desde: null,
  hasta: null,
  diasSemana: [5],
  horaDesde: '17:00',
  horaHasta: '19:00',
  activa: true,
  estado: 'vigente',
});

/** @param {'restaurante' | 'supermercado'} tipoNegocio */
function sesionDe(tipoNegocio) {
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Dueña', email: 'd@x.test', rol: 'dueno' };
  sesion.negocio = { id: 'n1', nombre: 'Negocio de prueba', nit: '900000000', tipoNegocio };
}

beforeEach(() => {
  setActivePinia(useNuxtApp().$pinia);
  fetchFalso.mockReset();
});

describe('el formulario de promociones', () => {
  it('en un restaurante cambia los días y la franja, y los manda al API', async () => {
    sesionDe('restaurante');
    /** @type {any} */
    let enviado = null;
    simularBackend(fetchFalso, {
      'PUT /promociones/p1': (opciones) => {
        enviado = opciones.body;
        return { ...HORA_FELIZ, ...opciones.body };
      },
    });
    const formulario = await mountSuspended(FormularioPromocion, {
      props: { promocion: HORA_FELIZ },
    });

    // Lo guardado: el viernes elegido y la franja, que se lee abajo.
    const dia = (/** @type {string} */ nombre) => formulario.get(`button[aria-label="${nombre}"]`);
    expect(dia('viernes').attributes('aria-pressed')).toBe('true');
    expect(dia('sábado').attributes('aria-pressed')).toBe('false');
    expect(formulario.text().replace(/\s/g, ' ')).toContain(
      'Rige: Viernes, de 5:00 p. m. a 7:00 p. m.',
    );

    // Se suma el sábado y la franja se alarga hasta las 2 de la mañana.
    await dia('sábado').trigger('click');
    await formulario.findAll('input[type="time"]')[1]?.setValue('02:00');
    expect(formulario.text()).toContain('Viernes y sábado');

    await formulario.get('form').trigger('submit');
    await flushPromises();
    expect(enviado).toMatchObject({
      tipo: 'lleve_pague',
      lleve: 2,
      pague: 1,
      diasSemana: [5, 6],
      horaDesde: '17:00',
      horaHasta: '02:00',
    });
    expect(formulario.emitted('guardada')).toHaveLength(1);
  });

  it('la franja va completa: sin la hora de fin no se guarda', async () => {
    sesionDe('restaurante');
    const formulario = await mountSuspended(FormularioPromocion, {
      props: { promocion: { ...HORA_FELIZ, horaHasta: null, horaDesde: '17:00' } },
    });

    await formulario.get('form').trigger('submit');
    await flushPromises();
    expect(formulario.get('[role="alert"]').text()).toContain('la hora de inicio y la de fin');
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it('en SuperZenda no hay días ni franja', async () => {
    sesionDe('supermercado');
    const formulario = await mountSuspended(FormularioPromocion, { props: { promocion: null } });

    expect(formulario.find('button[aria-label="viernes"]').exists()).toBe(false);
    expect(formulario.find('input[type="time"]').exists()).toBe(false);
    expect(formulario.text()).toContain('Lo ve el cliente en la caja y en el recibo');
  });
});
