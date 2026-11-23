// @ts-check
// Pruebas de la sesión de la consola de Zenda, con un backend simulado:
// - el refresh token vive solo en la pestaña (sessionStorage) y el token de acceso en memoria;
// - una sola renovación aunque fallen varias peticiones a la vez;
// - la sesión del negocio y la de la consola son aparte;
// - el ingreso de la consola dice lo suyo.
// La navegación (a qué ingreso lleva a cada quien) está en navegacionConsola.test.js.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useApiConsola } from '~/composables/useApi.js';
import PaginaIngresoConsola from '~/pages/consola/ingresar.vue';
import { useSesionStore } from '~/stores/sesion.js';
import { useSesionConsolaStore } from '~/stores/sesionConsola.js';
import { MENSAJES_CONSOLA } from '~/utils/consola.js';
import {
  CUENTA_ZENDA,
  NEGOCIO,
  USUARIO,
  errorDelApi,
  sesionDeConsola,
  sesionDelApi,
  simularBackend as simularBackendCon,
} from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

/** @param {Record<string, (opciones: any) => any>} rutas */
const simularBackend = (rutas) => simularBackendCon(fetchFalso, rutas);

/** @param {string} ruta */
const llamadasA = (ruta) => fetchFalso.mock.calls.filter(([r]) => r === ruta);

beforeEach(() => {
  setActivePinia(createPinia());
  localStorage.clear();
  sessionStorage.clear();
  fetchFalso.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('sesión de la consola', () => {
  it('al ingresar, el refresh token queda solo en la pestaña y el token de acceso en memoria', async () => {
    simularBackend({ 'POST /plataforma/auth/login': () => sesionDeConsola('1') });
    const consola = useSesionConsolaStore();

    await consola.ingresar({ email: CUENTA_ZENDA.email, password: 'secreta' });

    expect(consola.activa).toBe(true);
    expect(consola.cuenta?.nombre).toBe('Kevin Acevedo');
    expect(sessionStorage.getItem('zenda:consola:refresh-token')).toBe('consola.refresh-1');
    expect(JSON.stringify(sessionStorage)).not.toContain('consola-acceso-1');
    // Nada de la consola queda en el navegador después de cerrar la pestaña.
    expect(JSON.stringify(localStorage)).not.toContain('consola');
  });

  it('varias peticiones con el token vencido hacen UNA sola renovación', async () => {
    let renovaciones = 0;
    simularBackend({
      'POST /plataforma/auth/login': () => sesionDeConsola('1'),
      'POST /plataforma/auth/refresh': () => sesionDeConsola(String(++renovaciones + 1)),
      'GET /plataforma/planes': (opciones) => {
        if (opciones.headers.Authorization === 'Bearer consola-acceso-1') {
          throw errorDelApi(401, 'TOKEN_EXPIRADO');
        }
        return { planes: [], modulos: [] };
      },
    });
    const consola = useSesionConsolaStore();
    await consola.ingresar({ email: CUENTA_ZENDA.email, password: 'secreta' });

    const api = useApiConsola();
    await Promise.all([api.get('/plataforma/planes'), api.get('/plataforma/planes')]);

    expect(llamadasA('/plataforma/auth/refresh')).toHaveLength(1);
    expect(llamadasA('/plataforma/auth/refresh')[0][1].body).toEqual({
      refreshToken: 'consola.refresh-1',
    });
    expect(consola.tokenAcceso).toBe('consola-acceso-2');
  });

  it('al recargar, recupera la sesión de la pestaña', async () => {
    sessionStorage.setItem('zenda:consola:refresh-token', 'consola.refresh-1');
    simularBackend({ 'POST /plataforma/auth/refresh': () => sesionDeConsola('2') });

    const recuperada = await useSesionConsolaStore().restaurar();

    expect(recuperada).toBe(true);
    expect(useSesionConsolaStore().cuenta?.email).toBe(CUENTA_ZENDA.email);
  });

  it('si ya pasó su hora, el backend no la renueva y el ingreso dice por qué terminó', async () => {
    sessionStorage.setItem('zenda:consola:refresh-token', 'consola.refresh-1');
    sessionStorage.setItem('zenda:consola:sesion-hasta', '2020-01-01T00:00:00.000Z');
    simularBackend({
      'POST /plataforma/auth/refresh': () => {
        throw errorDelApi(401, 'REFRESH_INVALIDO');
      },
    });
    const consola = useSesionConsolaStore();

    expect(await consola.restaurar()).toBe(false);
    expect(consola.motivoCierre).toBe(MENSAJES_CONSOLA.SESION_VENCIDA);
    expect(sessionStorage.getItem('zenda:consola:refresh-token')).toBeNull();
  });

  it('salir cierra la sesión en la pestaña y avisa al backend', async () => {
    simularBackend({
      'POST /plataforma/auth/login': () => sesionDeConsola('1'),
      'POST /plataforma/auth/logout': () => undefined,
    });
    const consola = useSesionConsolaStore();
    await consola.ingresar({ email: CUENTA_ZENDA.email, password: 'secreta' });

    await consola.salir();

    expect(consola.activa).toBe(false);
    expect(llamadasA('/plataforma/auth/logout')[0][1].body).toEqual({
      refreshToken: 'consola.refresh-1',
    });
  });

  it('la sesión del negocio y la de la consola son aparte', async () => {
    simularBackend({
      'POST /auth/login': () => sesionDelApi('1'),
      'GET /auth/yo': () => ({ usuario: USUARIO, negocio: NEGOCIO }),
      'POST /plataforma/auth/login': () => sesionDeConsola('1'),
      'POST /plataforma/auth/logout': () => undefined,
    });
    const negocio = useSesionStore();
    const consola = useSesionConsolaStore();
    await negocio.ingresar({ nit: NEGOCIO.nit, email: USUARIO.email, password: 'x' });
    await consola.ingresar({ email: CUENTA_ZENDA.email, password: 'secreta' });

    await consola.salir();

    expect(negocio.activa).toBe(true);
    expect(localStorage.getItem('zenda:refresh-token')).toBe('n1.refresh-1');
  });
});

describe('ingreso a la consola', () => {
  /** @param {Awaited<ReturnType<typeof mountSuspended>>} pagina */
  async function enviar(pagina) {
    await pagina.find('input[type="email"]').setValue(CUENTA_ZENDA.email);
    await pagina.find('input[autocomplete="current-password"]').setValue('mala');
    await pagina.find('form').trigger('submit');
  }

  it('con datos incorrectos dice "correo o contraseña", sin NIT, y borra la contraseña', async () => {
    simularBackend({
      'POST /plataforma/auth/login': () => {
        throw errorDelApi(401, 'CREDENCIALES_INVALIDAS');
      },
    });
    const pagina = await mountSuspended(PaginaIngresoConsola);

    await enviar(pagina);

    await vi.waitFor(() => expect(pagina.text()).toContain('Correo o contraseña incorrectos.'));
    expect(
      /** @type {HTMLInputElement} */ (
        pagina.find('input[autocomplete="current-password"]').element
      ).value,
    ).toBe('');
  });

  it('si la consola está apagada en el servidor, lo dice', async () => {
    simularBackend({
      'POST /plataforma/auth/login': () => {
        throw errorDelApi(404, 'NOT_FOUND');
      },
    });
    const pagina = await mountSuspended(PaginaIngresoConsola);

    await enviar(pagina);

    await vi.waitFor(() => expect(pagina.text()).toContain(MENSAJES_CONSOLA.NO_DISPONIBLE));
  });
});
