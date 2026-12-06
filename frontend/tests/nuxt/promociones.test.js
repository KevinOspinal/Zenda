// @ts-check
// Pruebas de las promociones con un backend simulado:
// - El formulario: en un restaurante se eligen los días y la franja (la hora feliz) y se mandan
//   al API; en SuperZenda no aparecen.
// - Dividir la cuenta: cada cuenta muestra su total con sus promociones (la vista previa del API).
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp } from '#imports';
import { setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ModalDividir from '~/components/caja/ModalDividir.vue';
import FormularioPromocion from '~/components/promociones/FormularioPromocion.vue';
import { montarEnLaApp, simularBackend } from './ayudantes.js';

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

describe('dividir la cuenta con promociones', () => {
  /** Mesa con tres cervezas en 2x1: una gratis. */
  const PEDIDO = Object.freeze({
    id: 'p1',
    total: '16000',
    items: [
      {
        id: 'cervezas',
        cantidad: '3',
        precioUnitario: '8000',
        descuento: '8000',
        producto: { nombre: 'Cerveza' },
        opciones: [],
      },
    ],
  });
  /** El texto de la ventana, sin los espacios que no se parten. */
  const textoDeLaVentana = () =>
    (document.querySelector('[role="dialog"]')?.textContent ?? '').replace(/\u00a0/g, ' ');

  it('cada cuenta muestra su total con sus promociones, sin dividir nada', async () => {
    /** @type {any[]} */
    const simulaciones = [];
    simularBackend(fetchFalso, {
      'POST /pedidos/p1/dividir/simular': (opciones) => {
        simulaciones.push(opciones.body);
        // Dos cervezas se quedan (siguen en 2x1) y una pasa sola.
        return {
          original: { total: '8000', ahorro: '8000.00' },
          nuevo: { total: '8000', ahorro: '0.00' },
        };
      },
    });
    const ventana = await montarEnLaApp(ModalDividir, { abierto: true, pedido: PEDIDO });

    // Sin mover nada: el total del pedido, que ya trae el 2x1.
    await vi.waitFor(() => expect(textoDeLaVentana()).toMatch(/Cuenta actual\s*\$ 16\.000/));
    expect(textoDeLaVentana()).toContain('Ahorro con promociones: $ 8.000');

    /** @type {HTMLButtonElement | null} */ (
      document.querySelector('button[aria-label="Pasar una unidad de Cerveza"]')
    )?.click();

    // Un momento después del toque llega la vista previa (una sola consulta).
    await vi.waitFor(() => expect(simulaciones).toHaveLength(1));
    expect(simulaciones[0]).toEqual({ items: [{ itemId: 'cervezas', cantidad: '1' }] });
    await vi.waitFor(() => expect(textoDeLaVentana()).toMatch(/Cuenta actual\s*\$ 8\.000/));
    const texto = textoDeLaVentana();
    expect(texto).toContain('Ahorro con promociones: $ 8.000');
    expect(texto).toMatch(/Cuenta nueva\s*\$ 8\.000/);
    expect(texto).toContain('un 2x1 vale solo si las dos unidades quedan en la misma cuenta');
    // No dividió nada.
    expect(fetchFalso.mock.calls.map(([ruta]) => ruta)).not.toContain('/pedidos/p1/dividir');
    ventana.unmount();
  });

  it('si la vista previa no llega, muestra la suma sin promociones y lo dice', async () => {
    simularBackend(fetchFalso, {
      'POST /pedidos/p1/dividir/simular': () => {
        throw new Error('sin señal');
      },
    });
    const ventana = await montarEnLaApp(ModalDividir, { abierto: true, pedido: PEDIDO });
    await vi.waitFor(() => expect(textoDeLaVentana()).toContain('Cuenta actual'));

    /** @type {HTMLButtonElement | null} */ (
      document.querySelector('button[aria-label="Pasar una unidad de Cerveza"]')
    )?.click();

    await vi.waitFor(() =>
      expect(textoDeLaVentana()).toContain('Estos valores van sin promociones'),
    );
    // La suma de cada cuenta, sin el 2x1: dos cervezas y una.
    expect(textoDeLaVentana()).toMatch(/Cuenta actual\s*\$ 16\.000/);
    expect(textoDeLaVentana()).toMatch(/Cuenta nueva\s*\$ 8\.000/);
    ventana.unmount();
  });
});

describe('las promociones de hoy del menú', () => {
  it('se traen solo con el módulo, una vez para varias pantallas, y se guardan unos minutos', async () => {
    const sesion = useSesionStore();
    sesion.negocio = {
      id: 'sin-promos',
      nombre: 'La Fonda',
      nit: '900000000',
      tipoNegocio: 'restaurante',
      modulos: ['reportes'],
    };
    simularBackend(fetchFalso, { 'GET /promociones/hoy': () => [{ id: 'cerveza-2x1' }] });
    const promociones = usePromocionesDeHoyStore();

    // Sin el módulo no se piden.
    await promociones.cargar();
    expect(fetchFalso).not.toHaveBeenCalled();

    // Con el módulo: dos pantallas a la vez hacen una sola consulta, y la siguiente usa la guardada.
    sesion.negocio = { ...sesion.negocio, id: 'con-promos', modulos: ['promociones'] };
    await Promise.all([promociones.cargar(), promociones.cargar()]);
    await promociones.cargar();
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(promociones.lista).toEqual([{ id: 'cerveza-2x1' }]);
  });
});
