// @ts-check
// Prueba app.vue completo, con el router de verdad: a qué ingreso lleva el middleware a quien
// va a la consola de Zenda, y que con sesión se vea el layout de la consola.
// Usa el Pinia de la app (no uno nuevo por prueba): así la sesión con la que se ingresa es la
// misma que ve el middleware. Por eso cada prueba deja las sesiones como las encontró.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '~/app.vue';
import { useSesionStore } from '~/stores/sesion.js';
import { useSesionConsolaStore } from '~/stores/sesionConsola.js';
import {
  CUENTA_ZENDA,
  NEGOCIO,
  USUARIO,
  sesionDeConsola,
  sesionDelApi,
  simularBackend as simularBackendCon,
} from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

/** @param {Record<string, (opciones: any) => any>} rutas */
const simularBackend = (rutas) =>
  simularBackendCon(fetchFalso, {
    'POST /auth/logout': () => undefined,
    'POST /plataforma/auth/logout': () => undefined,
    ...rutas,
  });

beforeEach(() => {
  fetchFalso.mockReset();
});

afterEach(async () => {
  await useSesionStore().salir();
  await useSesionConsolaStore().salir();
});

describe('navegación de la consola', () => {
  it('sin sesión de la consola lleva a su ingreso, aunque haya sesión de un negocio', async () => {
    simularBackend({
      'POST /auth/login': () => sesionDelApi('1', { ...USUARIO, rol: 'administrador_zenda' }),
      'GET /auth/yo': () => ({
        usuario: { ...USUARIO, rol: 'administrador_zenda' },
        negocio: NEGOCIO,
      }),
    });
    await useSesionStore().ingresar({ nit: NEGOCIO.nit, email: USUARIO.email, password: 'x' });

    const app = await mountSuspended(App, { route: '/consola/planes' });

    await vi.waitFor(() => expect(app.text()).toContain('Ingresa a la consola'), {
      timeout: 4000,
    });
    // La sesión del negocio sigue: ir a la consola no la cierra.
    expect(useSesionStore().activa).toBe(true);
  });

  it('con sesión, /consola lleva a los negocios, con el sello de la consola', async () => {
    simularBackend({ 'POST /plataforma/auth/login': () => sesionDeConsola('1') });
    await useSesionConsolaStore().ingresar({ email: CUENTA_ZENDA.email, password: 'secreta' });

    const app = await mountSuspended(App, { route: '/consola' });

    // La redirección pasa por el middleware y la carga del layout: se le da más tiempo.
    await vi.waitFor(() => expect(app.find('header h1').text()).toBe('Negocios'), {
      timeout: 4000,
    });
    expect(app.text()).toContain('Consola de Zenda');
  });

  it('la sesión de la consola no abre las páginas de un negocio', async () => {
    simularBackend({ 'POST /plataforma/auth/login': () => sesionDeConsola('1') });
    await useSesionConsolaStore().ingresar({ email: CUENTA_ZENDA.email, password: 'secreta' });

    const app = await mountSuspended(App, { route: '/admin/configuracion' });

    await vi.waitFor(() => expect(app.text()).toContain('Entra con tu correo y tu contraseña.'), {
      timeout: 4000,
    });
  });

  it('al cerrar la sesión de la consola, vuelve a su ingreso', async () => {
    simularBackend({ 'POST /plataforma/auth/login': () => sesionDeConsola('1') });
    const consola = useSesionConsolaStore();
    await consola.ingresar({ email: CUENTA_ZENDA.email, password: 'secreta' });
    const app = await mountSuspended(App, { route: '/consola/historial' });
    await vi.waitFor(() => expect(app.find('header h1').text()).toBe('Historial'), {
      timeout: 4000,
    });

    await consola.salir();

    await vi.waitFor(() => expect(app.text()).toContain('Ingresa a la consola'), {
      timeout: 4000,
    });
  });
});
