// @ts-check
// Prueba app.vue completo, con el router de verdad: en una pantalla que el plan no trae se ve
// "Esto viene en el plan…" (SegunElPlan, en el slot de <NuxtPage>), y desde ahí se puede ir a
// otra sección con su título.
// Nota: aquí no se reproduce que la ruta del layout se quede vieja si la tarjeta reemplaza a
// <NuxtPage> (ver SegunElPlan.vue): el entorno de pruebas monta su propia <NuxtPage>, que
// termina la navegación por su cuenta. Eso se revisa en el navegador.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { describe, expect, it, vi } from 'vitest';
import App from '~/app.vue';
import { useSesionStore } from '~/stores/sesion.js';
import { NEGOCIO, sesionDelApi, simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

describe('navegar desde una pantalla que el plan no trae', () => {
  it('al ir a otra sección, se ve esa sección y su título', async () => {
    // La dueña de un negocio sin módulos opcionales.
    const duena = { id: 'u1', nombre: 'Rosa Montoya', email: 'rosa@x.test', rol: 'dueno' };
    simularBackend(fetchFalso, {
      'POST /auth/login': () => sesionDelApi('1', duena),
      'GET /auth/yo': () => ({ usuario: duena, negocio: { ...NEGOCIO, modulos: [] } }),
      'GET /planes': () => ({ planes: [], modulos: [] }),
    });
    await useSesionStore().ingresar({ nit: NEGOCIO.nit, email: duena.email, password: 'x' });

    const app = await mountSuspended(App, { route: '/admin/inventario' });
    await vi.waitFor(() => expect(app.text()).toContain('Inventario no viene en tu plan'));

    await navigateTo('/perfil');

    await vi.waitFor(() => expect(app.find('header h1').text()).toBe('Perfil'));
    expect(app.text()).not.toContain('No viene en tu plan');
  });
});
