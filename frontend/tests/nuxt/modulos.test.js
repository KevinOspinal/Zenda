// @ts-check
// Pruebas de los módulos del plan en las pantallas:
// - El menú solo muestra lo que el plan trae; si alguien entra a una pantalla que no trae, ve
//   "Esto viene en el plan…" (y la pantalla no se monta), con qué hacer según su rol.
// - Cuando Zenda cambia el plan (negocio:plan), la app se pone al día y el dueño lo sabe.
// - "Qué incluye" del plan, "Personalizar" (los interruptores) y el límite de usuarios.
// - Sin domicilios, la caja no invita a registrar uno.
import { UApp } from '#components';
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import FormularioPlanPersonalizado from '~/components/admin/FormularioPlanPersonalizado.vue';
import QueIncluyeElPlan from '~/components/admin/QueIncluyeElPlan.vue';
import PedidosDeCaja from '~/components/caja/PedidosDeCaja.vue';
import SegunElPlan from '~/components/comunes/SegunElPlan.vue';
import UsoDelLimite from '~/components/usuarios/UsoDelLimite.vue';
import LayoutPrincipal from '~/layouts/default.vue';
import { useSesionStore } from '~/stores/sesion.js';
import { simularBackend } from './ayudantes.js';

const { fetchFalso, rutaFalsa } = vi.hoisted(() => ({
  fetchFalso: vi.fn(),
  // La ruta que ve el layout. Se simula para no mover el router de verdad.
  rutaFalsa: { path: '/admin/inventario', meta: /** @type {Record<string, unknown>} */ ({}) },
}));
mockNuxtImport('$fetch', () => fetchFalso);
mockNuxtImport('useRoute', () => () => rutaFalsa);

const RESTAURANTE = ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes'];

/** Catálogo como lo entrega GET /planes. */
const CATALOGO = {
  planes: [
    {
      clave: 'esencial',
      nombre: 'Esencial',
      descripcion: null,
      precioMensual: '70000',
      precioAnual: '700000',
      maxUsuarios: 3,
      modulos: [],
    },
    {
      clave: 'restaurante',
      nombre: 'Restaurante',
      descripcion: null,
      precioMensual: '120000',
      precioAnual: '1200000',
      maxUsuarios: 10,
      modulos: RESTAURANTE,
    },
    {
      clave: 'pro',
      nombre: 'Pro',
      descripcion: null,
      precioMensual: '200000',
      precioAnual: '2000000',
      maxUsuarios: null,
      modulos: [...RESTAURANTE, 'auditoria', 'historial_caja'],
    },
  ],
  modulos: [
    {
      clave: 'inventario',
      nombre: 'Inventario',
      descripcion: 'Existencias de los productos, compras y ajustes',
    },
  ],
};

/**
 * Suscripción como la entrega el API.
 * @param {Partial<import('~/utils/suscripcion.js').Suscripcion>} [cambios]
 */
const suscripcion = (cambios = {}) => ({
  plan: 'esencial',
  nombrePlan: 'Esencial',
  enPrueba: false,
  cicloPago: /** @type {'mensual'} */ ('mensual'),
  precio: '70000',
  venceEl: '2026-12-19',
  graciaHasta: '2026-12-22',
  diasRestantes: 26,
  suspendidaAMano: false,
  estado: /** @type {'al_dia'} */ ('al_dia'),
  ajustes: { modulosAgregados: [], modulosQuitados: [], maxUsuarios: null, precioAcordado: null },
  ...cambios,
});

/**
 * Sesión de un rol en un negocio con esos módulos.
 * @param {import('~/utils/roles.js').Rol} rol
 * @param {string[]} modulos
 */
function sesionComo(rol, modulos) {
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Rosa Montoya', email: 'rosa@x.test', rol };
  sesion.negocio = {
    id: 'n1',
    nombre: 'La Industria',
    nit: '900111222',
    suscripcion: suscripcion(),
    modulos,
    maxUsuarios: 3,
  };
  return sesion;
}

/**
 * Monta algo dentro de <UApp>, como en la app real: sus tooltips lo necesitan.
 * @param {any} componente
 * @param {Record<string, unknown>} [props]
 * @param {Record<string, () => unknown>} [slots]
 */
const dentroDeLaApp = (componente, props = {}, slots = {}) =>
  mountSuspended(
    defineComponent({ render: () => h(UApp, null, () => h(componente, props, slots)) }),
  );

/**
 * Monta una página de mentiras en la sección indicada como en app.vue: dentro del layout
 * principal y de SegunElPlan.
 */
function montarPagina(/** @type {string} */ seccion) {
  rutaFalsa.meta = { seccion };
  const pagina = () => h('p', { 'data-pagina': '' }, 'Contenido de la página');
  return dentroDeLaApp(LayoutPrincipal, {}, { default: () => h(SegunElPlan, { seccion }, pagina) });
}

beforeEach(() => {
  fetchFalso.mockReset();
  simularBackend(fetchFalso, { 'GET /planes': () => CATALOGO });
  rutaFalsa.meta = {};
  useToast().clear();
});

describe('pantallas de un módulo que el plan no trae', () => {
  it('el dueño ve en qué plan viene y lo pide por WhatsApp; la pantalla no se monta', async () => {
    sesionComo('dueno', []);
    const layout = await montarPagina('inventario');

    await vi.waitFor(() =>
      expect(layout.text()).toContain('Inventario viene en el plan Restaurante'),
    );
    expect(layout.text()).toContain('Existencias de los productos, compras y ajustes.');
    expect(layout.text()).toContain('Tu plan actual es Esencial.');
    expect(layout.find('[data-pagina]').exists()).toBe(false);
    const whatsapp = layout.find('a[href^="https://wa.me/"]');
    expect(decodeURIComponent(whatsapp.attributes('href') ?? '')).toContain(
      'quiero agregar Inventario a mi plan',
    );
    // La navegación ya no la muestra.
    expect(layout.find('a[href="/admin/inventario"]').exists()).toBe(false);
  });

  it('al administrador de Zenda lo lleva al plan del negocio, donde lo enciende', async () => {
    sesionComo('administrador_zenda', []);
    const layout = await montarPagina('auditoria');

    await vi.waitFor(() => expect(layout.text()).toContain('Auditoría viene en el plan Pro'));
    // La navegación también enlaza a Configuración: se busca el botón de la tarjeta.
    const activar = layout
      .findAll('a[href="/admin/configuracion"]')
      .find((enlace) => enlace.text().includes('Activarlo en el plan'));
    expect(activar).toBeTruthy();
  });

  it('a los demás les dice que se lo pidan al dueño', async () => {
    sesionComo('cajero', []);
    const layout = await montarPagina('clientes');

    await vi.waitFor(() =>
      expect(layout.text()).toContain('Clientes viene en el plan Restaurante'),
    );
    expect(layout.text()).toContain('Pídele al dueño del negocio que lo agregue.');
    expect(layout.find('a[href^="https://wa.me/"]').exists()).toBe(false);
  });

  it('si su plan lo trae pero Zenda se lo quitó, no le ofrece el mismo plan', async () => {
    const sesion = sesionComo('dueno', ['domicilios', 'clientes']);
    if (sesion.negocio) {
      sesion.negocio.suscripcion = suscripcion({ plan: 'restaurante', nombrePlan: 'Restaurante' });
    }
    const layout = await montarPagina('inventario');

    await vi.waitFor(() => expect(layout.text()).toContain('Inventario no viene en tu plan'));
    expect(layout.text()).not.toContain('viene en el plan Restaurante');
    expect(layout.text()).not.toContain('Tu plan actual es');
  });

  it('con el módulo en el plan, la pantalla se ve normal', async () => {
    sesionComo('dueno', RESTAURANTE);
    const layout = await montarPagina('inventario');

    expect(layout.find('[data-pagina]').exists()).toBe(true);
    expect(layout.text()).not.toContain('No viene en tu plan');
  });
});

describe('cuando Zenda cambia el plan (negocio:plan)', () => {
  /** El oyente del evento que registró la app. */
  const alCambiarPlan = () => {
    const [oyente] = useNuxtApp().$socket.listeners('negocio:plan');
    expect(oyente).toBeTypeOf('function');
    return oyente;
  };

  it('la app se pone al día al instante y el dueño sabe qué cambió', async () => {
    const sesion = sesionComo('dueno', []);
    const layout = await montarPagina('inventario');
    await vi.waitFor(() => expect(layout.text()).toContain('No viene en tu plan'));

    alCambiarPlan()({
      suscripcion: suscripcion({
        ajustes: { ...suscripcion().ajustes, modulosAgregados: ['inventario'] },
      }),
      modulos: ['inventario'],
      maxUsuarios: 3,
    });

    expect(sesion.tiene('inventario')).toBe(true);
    await vi.waitFor(() => expect(layout.find('[data-pagina]').exists()).toBe(true));
    const aviso = useToast().toasts.value.find((t) => t.title === 'Tu plan de Zenda cambió');
    expect(aviso?.description).toBe('Ahora tienes Inventario.');
  });

  it('a Zenda no le avisa: fue quien lo cambió', () => {
    sesionComo('administrador_zenda', RESTAURANTE);

    alCambiarPlan()({ suscripcion: suscripcion(), modulos: [], maxUsuarios: 3 });

    expect(useSesionStore().negocio?.modulos).toEqual([]);
    expect(useToast().toasts.value).toEqual([]);
  });
});

describe('el plan en la configuración', () => {
  it('"Qué incluye" marca lo que trae y lo que no, y el límite de usuarios', async () => {
    const lista = await mountSuspended(QueIncluyeElPlan, {
      props: { modulos: ['inventario', 'reportes'], maxUsuarios: 3 },
    });

    expect(lista.text()).toContain('Hasta 3 usuarios');
    const filas = lista.findAll('li').map((fila) => fila.text());
    expect(filas.find((fila) => fila.startsWith('Inventario'))).toContain('incluido');
    expect(filas.find((fila) => fila.startsWith('Inventario'))).not.toContain('No incluido');
    expect(filas.find((fila) => fila.startsWith('Domicilios'))).toContain('No incluido');
  });

  it('los interruptores marcan si el módulo viene en el plan o es un ajuste, y se envía lo que cambió', async () => {
    simularBackend(fetchFalso, {
      'GET /planes': () => CATALOGO,
      'PATCH /negocios/actual/suscripcion': () => ({}),
    });
    const formulario = await mountSuspended(FormularioPlanPersonalizado, {
      props: {
        negocio: {
          suscripcion: suscripcion({
            plan: 'restaurante',
            nombrePlan: 'Restaurante',
            ajustes: {
              modulosAgregados: ['auditoria'],
              modulosQuitados: ['clientes'],
              maxUsuarios: null,
              precioAcordado: null,
            },
          }),
          modulos: ['domicilios', 'avisos_mesero', 'inventario', 'reportes', 'auditoria'],
          maxUsuarios: 10,
        },
      },
    });

    /** La fila de un módulo, por su nombre. */
    const fila = (/** @type {string} */ nombre) =>
      formulario.findAll('fieldset > div').find((div) => div.text().startsWith(nombre));
    expect(fila('Domicilios')?.text()).toContain('Viene en el plan');
    expect(fila('Auditoría')?.text()).toContain('Agregado');
    expect(fila('Clientes')?.text()).toContain('Quitado');
    await vi.waitFor(() =>
      expect(formulario.find('input[type="number"]').attributes('placeholder')).toBe(
        'El del plan: 10',
      ),
    );

    // Sin cambios no hay nada que guardar.
    const guardar = () => formulario.find('button[type="submit"]');
    expect(guardar().attributes('disabled')).toBeDefined();

    // Apaga domicilios y le da un límite propio de 5 usuarios.
    await fila('Domicilios')?.find('button[role="switch"]').trigger('click');
    await formulario.find('input[type="number"]').setValue('5');
    await vi.waitFor(() => expect(fila('Domicilios')?.text()).toContain('Quitado'));
    expect(guardar().attributes('disabled')).toBeUndefined();
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() => {
      const llamada = fetchFalso.mock.calls.find(([, o]) => o?.method === 'PATCH');
      expect(llamada?.[1]?.body).toEqual({
        modulos: ['avisos_mesero', 'inventario', 'reportes', 'auditoria'],
        maxUsuarios: 5,
      });
    });
  });

  it('en Usuarios se ve cuánto del límite está usado y cuándo se llenó', async () => {
    const libre = await dentroDeLaApp(UsoDelLimite, {
      uso: { usados: 4, limite: 10, lleno: false },
    });
    const lleno = await dentroDeLaApp(UsoDelLimite, { uso: { usados: 3, limite: 3, lleno: true } });

    expect(libre.text()).toContain('4 de 10 usuarios del plan');
    expect(lleno.text()).toContain('3 de 3 usuarios del plan');
    expect(lleno.text()).toContain('Lleno');
  });
});

describe('la caja según el plan', () => {
  it('sin domicilios, no invita a registrar uno', async () => {
    const conDomicilios = await mountSuspended(PedidosDeCaja, { props: { pedidos: [] } });
    const sinDomicilios = await mountSuspended(PedidosDeCaja, {
      props: { pedidos: [], conDomicilios: false },
    });

    expect(conDomicilios.text()).toContain('Nuevo domicilio');
    expect(sinDomicilios.text()).toContain('Venta de mostrador');
    expect(sinDomicilios.text()).not.toContain('Nuevo domicilio');
  });
});
