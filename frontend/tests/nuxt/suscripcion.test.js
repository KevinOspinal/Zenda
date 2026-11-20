// @ts-check
// Pruebas de lo que ve el negocio de su plan de Zenda: el aviso de arriba (prueba, por vencer,
// vencida) y "Tu plan de Zenda" en la configuración.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AvisoDelPlan from '~/components/comunes/AvisoDelPlan.vue';
import PaginaConfiguracion from '~/pages/admin/configuracion.vue';
import { useSesionStore } from '~/stores/sesion.js';
import { simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

/**
 * Suscripción como la entrega el API.
 * @param {Partial<import('~/utils/suscripcion.js').Suscripcion>} [cambios]
 * @returns {import('~/utils/suscripcion.js').Suscripcion}
 */
const suscripcion = (cambios = {}) => ({
  plan: 'prueba',
  cicloPago: null,
  venceEl: '2026-12-19',
  graciaHasta: '2026-12-22',
  diasRestantes: 12,
  suspendidaAMano: false,
  estado: 'prueba',
  ...cambios,
});

/**
 * Sesión de un rol en un negocio con esa suscripción.
 * @param {import('~/utils/roles.js').Rol} rol
 * @param {import('~/utils/suscripcion.js').Suscripcion} [conSuscripcion]
 */
function sesionComo(rol, conSuscripcion = suscripcion()) {
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Rosa Montoya', email: 'rosa@x.test', rol };
  sesion.negocio = {
    id: 'n1',
    nombre: 'La Industria',
    nit: '900111222',
    suscripcion: conSuscripcion,
  };
}

beforeEach(() => {
  fetchFalso.mockReset();
  localStorage.clear();
});

describe('aviso del plan', () => {
  it('el dueño en prueba ve cuántos días le quedan y un botón a WhatsApp de Zenda', async () => {
    sesionComo('dueno');
    const aviso = await mountSuspended(AvisoDelPlan);

    expect(aviso.text()).toContain('Prueba gratis: te quedan 12 días');
    const enlace = aviso.find('a[href^="https://wa.me/573137977250"]');
    expect(enlace.exists()).toBe(true);
    expect(enlace.text()).toContain('Elegir mi plan');
    expect(enlace.attributes('target')).toBe('_blank');
  });

  it('los empleados no lo ven: el plan es asunto del dueño', async () => {
    sesionComo(
      'mesero',
      suscripcion({ plan: 'restaurante', diasRestantes: -1, estado: 'vencida' }),
    );
    const aviso = await mountSuspended(AvisoDelPlan);

    expect(aviso.text()).toBe('');
  });

  it('se oculta por hoy y no vuelve a salir hasta mañana', async () => {
    sesionComo('dueno');
    const aviso = await mountSuspended(AvisoDelPlan);

    await aviso.find('button[aria-label="Ocultar el aviso por hoy"]').trigger('click');

    await vi.waitFor(() => expect(aviso.text()).toBe(''));
    const otraVez = await mountSuspended(AvisoDelPlan);
    expect(otraVez.text()).toBe('');
  });

  it('vencida, en rojo, dice hasta cuándo puede pagar y no se puede ocultar', async () => {
    sesionComo(
      'dueno',
      suscripcion({
        plan: 'restaurante',
        cicloPago: 'mensual',
        venceEl: '2026-11-19',
        graciaHasta: '2026-11-22',
        diasRestantes: -1,
        estado: 'vencida',
      }),
    );
    const aviso = await mountSuspended(AvisoDelPlan);

    expect(aviso.text()).toContain('Tu plan venció el 19 de noviembre');
    expect(aviso.text()).toContain('Tienes hasta el 22 de noviembre para pagar');
    expect(aviso.find('button[aria-label="Ocultar el aviso por hoy"]').exists()).toBe(false);
    expect(aviso.find('a[href^="https://wa.me/"]').text()).toContain('Renovar por WhatsApp');
  });

  it('al administrador de Zenda lo lleva a la configuración, donde registra el pago', async () => {
    sesionComo('administrador_zenda', suscripcion({ diasRestantes: -10, estado: 'suspendida' }));
    const aviso = await mountSuspended(AvisoDelPlan);

    expect(aviso.text()).toContain('La cuenta de este negocio está suspendida');
    expect(aviso.find('a[href="/admin/configuracion"]').exists()).toBe(true);
    expect(aviso.find('a[href^="https://wa.me/"]').exists()).toBe(false);
  });
});

describe('tu plan en la configuración', () => {
  it('el dueño ve su plan, hasta cuándo está pagado y cómo renovarlo', async () => {
    sesionComo('dueno');
    const alDia = suscripcion({
      plan: 'restaurante',
      cicloPago: 'anual',
      venceEl: '2027-11-19',
      diasRestantes: 364,
      estado: 'al_dia',
    });
    simularBackend(fetchFalso, {
      'GET /negocios/actual': () => ({
        id: 'n1',
        nombre: 'La Industria',
        nit: '900111222',
        regimenImpuesto: 'responsable_inc',
        propinaSugerida: '10',
        valorDomicilio: '3000',
        suscripcion: alDia,
      }),
    });
    const pagina = await mountSuspended(PaginaConfiguracion);

    await vi.waitFor(() => expect(pagina.text()).toContain('Tu plan de Zenda'));
    const seccion = pagina.findAll('section').find((s) => s.text().includes('Tu plan de Zenda'));
    expect(seccion?.text()).toContain('Pagado hasta el 19 de noviembre de 2027');
    expect(seccion?.text()).toContain('Restaurante');
    expect(seccion?.text()).toContain('Anual');
    expect(seccion?.text()).toContain('Al día');
    expect(seccion?.find('a[href^="https://wa.me/"]').text()).toContain(
      'Renovar o cambiar de plan',
    );
    // Lo que trae la configuración pone al día el aviso de arriba.
    expect(useSesionStore().negocio?.suscripcion).toEqual(alDia);
  });
});
