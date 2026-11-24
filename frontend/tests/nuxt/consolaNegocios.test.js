// @ts-check
// Pruebas de los negocios en la consola de Zenda, con un backend simulado:
// - la lista: contadores por estado que filtran y búsqueda al instante;
// - la ficha: los formularios del plan guardan en ESE negocio (/plataforma/negocios/:id/…) con
//   la sesión de la consola, no en el negocio de la sesión; un negocio que no existe lo dice;
// - crear un negocio con su dueño y el plan que prueba.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FormularioNuevoNegocio from '~/components/consola/FormularioNuevoNegocio.vue';
import PaginaFicha from '~/pages/consola/negocios/[id].vue';
import PaginaNegocios from '~/pages/consola/negocios/index.vue';
import { useNegociosConsolaStore } from '~/stores/negociosConsola.js';
import { usePlanesConsolaStore } from '~/stores/planesConsola.js';
import { useSesionConsolaStore } from '~/stores/sesionConsola.js';
import { CUENTA_ZENDA, errorDelApi, simularBackend } from './ayudantes.js';

const { fetchFalso, rutaFalsa } = vi.hoisted(() => ({
  fetchFalso: vi.fn(),
  // La ruta de la ficha. Se simula para no mover el router de verdad (su middleware quedaría
  // cambiado para las pruebas siguientes).
  rutaFalsa: {
    path: '/consola/negocios/n2',
    fullPath: '/consola/negocios/n2',
    params: /** @type {Record<string, string>} */ ({ id: 'n2' }),
    meta: /** @type {Record<string, unknown>} */ ({}),
  },
}));
mockNuxtImport('$fetch', () => fetchFalso);
mockNuxtImport('useRoute', () => () => rutaFalsa);

const SIN_AJUSTES = Object.freeze({
  modulosAgregados: [],
  modulosQuitados: [],
  maxUsuarios: null,
  precioAcordado: null,
});

/**
 * Un negocio como lo entrega GET /plataforma/negocios.
 * @param {string} id
 * @param {string} nombre
 * @param {string} nit
 * @param {import('~/utils/suscripcion.js').Suscripcion['estado']} estado
 */
const negocio = (id, nombre, nit, estado) => ({
  id,
  nombre,
  nit,
  ciudad: 'Bogotá',
  regimenImpuesto: 'responsable_inc',
  creadoEn: '2026-11-01T15:00:00.000Z',
  suscripcion: {
    plan: 'restaurante',
    nombrePlan: 'Restaurante',
    enPrueba: estado === 'prueba',
    cicloPago: estado === 'prueba' ? null : 'mensual',
    precio: '120000',
    venceEl: '2026-12-19',
    graciaHasta: '2026-12-22',
    diasRestantes: 26,
    suspendidaAMano: false,
    estado,
    ajustes: { ...SIN_AJUSTES },
  },
  modulos: ['domicilios', 'reportes'],
  maxUsuarios: 10,
  usuarios: { usados: 4, limite: 10 },
});

const NEGOCIOS = [
  negocio('n1', 'La Industria', '900111222', 'al_dia'),
  negocio('n2', 'Fogón Andino', '900555777', 'prueba'),
  negocio('n3', 'Café Sabana', '901234567', 'vencida'),
];

/** La ficha de Fogón Andino (GET /plataforma/negocios/n2). */
const ficha = (cambios = {}) => ({
  ...NEGOCIOS[1],
  duenos: [{ nombre: 'Ana Rojas', email: 'ana@fogon.test' }],
  historialDelPlan: [
    {
      fecha: '2026-11-01T15:00:00.000Z',
      accion: 'crear_negocio',
      autor: { nombre: 'Kevin Acevedo', desdeLaConsola: true },
      detalle: {
        nombre: 'Fogón Andino',
        nit: '900555777',
        plan: 'restaurante',
        dueno: { id: 'u1', nombre: 'Ana Rojas', email: 'ana@fogon.test' },
      },
    },
  ],
  ...cambios,
});

/**
 * Un plan como lo entrega GET /plataforma/planes.
 * @param {string} clave
 * @param {string} nombre
 * @param {string} precioMensual
 * @param {boolean} [archivado]
 */
const plan = (clave, nombre, precioMensual, archivado = false) => ({
  clave,
  nombre,
  descripcion: '',
  precioMensual,
  precioAnual: `${precioMensual}0`,
  maxUsuarios: 10,
  modulos: [],
  archivado,
  orden: 1,
  negocios: 0,
  creadoEn: '2026-11-01T15:00:00.000Z',
  actualizadoEn: '2026-11-01T15:00:00.000Z',
});

const PLANES = {
  planes: [
    plan('esencial', 'Esencial', '70000'),
    plan('restaurante', 'Restaurante', '120000'),
    plan('viejo', 'Plan viejo', '50000', true),
    { ...plan('super_esencial', 'Super Esencial', '150000'), tipoNegocio: 'supermercado' },
    { ...plan('super', 'Super', '250000'), tipoNegocio: 'supermercado' },
  ],
  modulos: [],
};

/**
 * El radio de un plan (el del tipo de negocio también puede valer "restaurante": el del plan
 * es el último).
 * @param {import('@vue/test-utils').VueWrapper} formulario
 * @param {string} clave
 */
const radioDelPlan = (formulario, clave) =>
  formulario.findAll(`button[role="radio"][value="${clave}"]`).at(-1);

/**
 * Llamadas al backend simulado en una ruta y método.
 * @param {string} metodo
 * @param {string} ruta
 */
const llamadasA = (metodo, ruta) =>
  fetchFalso.mock.calls.filter(([r, o]) => r === ruta && (o?.method ?? 'GET') === metodo);

/**
 * El diálogo abierto que contiene un texto (los modales van al final del body).
 * @param {string} texto
 */
const dialogoCon = (texto) =>
  vi.waitFor(() => {
    const dialogo = [...document.body.querySelectorAll('[role="dialog"]')].find((d) =>
      d.textContent?.includes(texto),
    );
    expect(dialogo).toBeTruthy();
    return /** @type {HTMLElement} */ (dialogo);
  });

beforeEach(() => {
  fetchFalso.mockReset();
  document.body.querySelectorAll('[role="dialog"]').forEach((dialogo) => dialogo.remove());
  // Una sesión de la consola activa, con su token de acceso.
  const consola = useSesionConsolaStore();
  consola.tokenAcceso = 'consola-acceso-1';
  consola.cuenta = CUENTA_ZENDA;
  consola.estado = 'activa';
  // La lista y los planes empiezan sin cargar y sin filtros (se guardan en la sesión).
  const negocios = useNegociosConsolaStore();
  negocios.negocios = [];
  negocios.estadoCarga = 'sin_cargar';
  negocios.verTodos();
  const planes = usePlanesConsolaStore();
  planes.planes = [];
  planes.estadoCarga = 'sin_cargar';
});

describe('lista de negocios de la consola', () => {
  it('muestra cada negocio con su plan, su estado y sus usuarios, y lleva a su ficha', async () => {
    simularBackend(fetchFalso, { 'GET /plataforma/negocios': () => ({ negocios: NEGOCIOS }) });
    const pagina = await mountSuspended(PaginaNegocios);

    await vi.waitFor(() => expect(pagina.text()).toContain('Fogón Andino'));
    // Con la sesión de la consola, no con la del negocio.
    expect(llamadasA('GET', '/plataforma/negocios')[0][1].headers.Authorization).toBe(
      'Bearer consola-acceso-1',
    );
    expect(pagina.text()).toContain('3 de 3 negocios');
    expect(pagina.text()).toContain('4 de 10');
    expect(pagina.text()).toContain('$ 120.000 al mes');
    expect(pagina.find('a[href="/consola/negocios/n2"]').exists()).toBe(true);
  });

  it('los contadores filtran por estado y la búsqueda encuentra por NIT', async () => {
    simularBackend(fetchFalso, { 'GET /plataforma/negocios': () => ({ negocios: NEGOCIOS }) });
    const pagina = await mountSuspended(PaginaNegocios);
    await vi.waitFor(() => expect(pagina.text()).toContain('Fogón Andino'));

    const vencidos = pagina.findAll('button').find((boton) => boton.text().includes('Vencidos'));
    await vencidos?.trigger('click');
    expect(pagina.text()).toContain('1 de 3 negocios');
    expect(pagina.find('a[href="/consola/negocios/n3"]').exists()).toBe(true);
    expect(pagina.find('a[href="/consola/negocios/n1"]').exists()).toBe(false);

    // Tocarlo otra vez muestra todos; la búsqueda usa el inicio del NIT.
    await vencidos?.trigger('click');
    await pagina.find('input[type="search"]').setValue('900.555');
    expect(pagina.text()).toContain('1 de 3 negocios');
    expect(pagina.find('a[href="/consola/negocios/n2"]').exists()).toBe(true);
  });

  it('separa los negocios de Zenda y de SuperZenda', async () => {
    const elAhorro = {
      ...negocio('n4', 'El Ahorro', '900777888', 'prueba'),
      tipoNegocio: 'supermercado',
    };
    simularBackend(fetchFalso, {
      'GET /plataforma/negocios': () => ({ negocios: [...NEGOCIOS, elAhorro] }),
    });
    const pagina = await mountSuspended(PaginaNegocios);
    await vi.waitFor(() => expect(pagina.text()).toContain('El Ahorro'));
    expect(pagina.text()).toContain('4 de 4 negocios');
    // Cada fila dice de qué tipo es.
    expect(pagina.find('a[href="/consola/negocios/n4"]').text()).toContain('SuperZenda');

    await pagina.find('[role="tab"][id$="-trigger-supermercado"]').trigger('mousedown');
    await vi.waitFor(() => expect(pagina.text()).toContain('1 de 1 negocio'));
    expect(pagina.find('a[href="/consola/negocios/n1"]').exists()).toBe(false);

    await pagina.find('[role="tab"][id$="-trigger-restaurante"]').trigger('mousedown');
    await vi.waitFor(() => expect(pagina.text()).toContain('3 de 3 negocios'));
    expect(pagina.find('a[href="/consola/negocios/n4"]').exists()).toBe(false);
  });

  it('sin negocios, invita a crear el primero', async () => {
    simularBackend(fetchFalso, { 'GET /plataforma/negocios': () => ({ negocios: [] }) });
    const pagina = await mountSuspended(PaginaNegocios);

    await vi.waitFor(() => expect(pagina.text()).toContain('Aún no hay negocios'));
  });
});

describe('ficha de un negocio en la consola', () => {
  it('muestra su plan, sus dueños, sus usuarios y la historia de su plan', async () => {
    simularBackend(fetchFalso, { 'GET /plataforma/negocios/n2': () => ficha() });
    const pagina = await mountSuspended(PaginaFicha);

    await vi.waitFor(() => expect(pagina.text()).toContain('Fogón Andino'));
    expect(pagina.text()).toContain('Plan de Zenda');
    expect(pagina.text()).toContain('Plan que prueba');
    expect(pagina.find('a[href="mailto:ana@fogon.test"]').exists()).toBe(true);
    expect(pagina.text()).toContain('4 de 10');
    // La historia: quién creó el negocio, desde la consola, con su dueño.
    expect(pagina.text()).toContain('Historia del plan');
    expect(pagina.text()).toContain('Ana Rojas (ana@fogon.test)');
    // Desde la consola no se le escribe a Zenda por WhatsApp: se habla del negocio.
    expect(pagina.text()).not.toContain('WhatsApp');
  });

  it('la historia muestra los cinco movimientos más recientes y los demás al pedirlos', async () => {
    const correccion = {
      fecha: '2026-11-20T15:00:00.000Z',
      accion: 'cambiar_suscripcion',
      autor: { nombre: 'Equipo Zenda', desdeLaConsola: false },
      detalle: null,
    };
    const conHistoria = ficha({
      historialDelPlan: [...Array(6).fill(correccion), ...ficha().historialDelPlan],
    });
    simularBackend(fetchFalso, { 'GET /plataforma/negocios/n2': () => conHistoria });
    const pagina = await mountSuspended(PaginaFicha);
    await vi.waitFor(() => expect(pagina.text()).toContain('Historia del plan'));

    expect(pagina.findAll('ol > li')).toHaveLength(5);
    // La creación es lo más antiguo: no se ve hasta pedir los anteriores.
    expect(pagina.text()).not.toContain('Ana Rojas (ana@fogon.test)');
    await pagina
      .findAll('button')
      .find((boton) => boton.text() === 'Ver los 2 anteriores')
      ?.trigger('click');
    expect(pagina.findAll('ol > li')).toHaveLength(7);
    expect(pagina.text()).toContain('Ana Rojas (ana@fogon.test)');
    expect(pagina.text()).toContain('administrador de Zenda del negocio');
  });

  it('registrar un pago guarda en ESE negocio con la sesión de la consola', async () => {
    const alDia = ficha({
      suscripcion: {
        ...ficha().suscripcion,
        enPrueba: false,
        cicloPago: 'mensual',
        estado: 'al_dia',
      },
    });
    simularBackend(fetchFalso, {
      'GET /plataforma/negocios/n2': () => ficha(),
      'GET /plataforma/planes': () => PLANES,
      'POST /plataforma/negocios/n2/pagos': () => alDia,
    });
    const negocios = useNegociosConsolaStore();
    negocios.negocios = [...NEGOCIOS];
    const pagina = await mountSuspended(PaginaFicha);
    await vi.waitFor(() => expect(pagina.text()).toContain('Registrar pago'));

    await pagina
      .findAll('button')
      .find((boton) => boton.text() === 'Registrar pago')
      ?.trigger('click');
    const dialogo = await dialogoCon('Se suma al vencimiento actual');
    // El catálogo es el de la consola, sin los planes archivados.
    await vi.waitFor(() =>
      expect(dialogo.querySelector('button[role="radio"][value="esencial"]')).toBeTruthy(),
    );
    expect(dialogo.querySelector('button[role="radio"][value="viejo"]')).toBeNull();
    /** @type {HTMLButtonElement} */ (dialogo.querySelector('button[type="submit"]')).click();

    await vi.waitFor(() =>
      expect(llamadasA('POST', '/plataforma/negocios/n2/pagos')).toHaveLength(1),
    );
    const [, opciones] = llamadasA('POST', '/plataforma/negocios/n2/pagos')[0];
    expect(opciones.headers.Authorization).toBe('Bearer consola-acceso-1');
    expect(opciones.body).toEqual({ plan: 'restaurante', cicloPago: 'mensual' });
    // Nada va al negocio de la sesión.
    expect(fetchFalso.mock.calls.some(([ruta]) => ruta.startsWith('/negocios/actual'))).toBe(false);
    // La ficha y la lista quedan al día.
    await vi.waitFor(() => expect(pagina.text()).toContain('Al día'));
    expect(negocios.negocios.find((uno) => uno.id === 'n2')?.suscripcion.estado).toBe('al_dia');
    expect(negocios.negocios.find((uno) => uno.id === 'n2')).not.toHaveProperty('duenos');
  });

  it('suspender pide confirmación y guarda en ese negocio', async () => {
    const suspendida = ficha({
      suscripcion: { ...ficha().suscripcion, suspendidaAMano: true, estado: 'suspendida' },
    });
    simularBackend(fetchFalso, {
      'GET /plataforma/negocios/n2': () => ficha(),
      'PATCH /plataforma/negocios/n2/suscripcion': () => suspendida,
    });
    const pagina = await mountSuspended(PaginaFicha);
    await vi.waitFor(() => expect(pagina.text()).toContain('Suspender'));

    await pagina
      .findAll('button')
      .find((boton) => boton.text() === 'Suspender')
      ?.trigger('click');
    const dialogo = await dialogoCon('¿Suspender la cuenta?');
    // En la consola no hay un "tú" que siga entrando al negocio.
    expect(dialogo.textContent).not.toContain('Solo tú podrás entrar');
    [...dialogo.querySelectorAll('button')]
      .find((boton) => boton.textContent?.includes('Sí, suspender'))
      ?.click();

    await vi.waitFor(() =>
      expect(llamadasA('PATCH', '/plataforma/negocios/n2/suscripcion')[0]?.[1].body).toEqual({
        suspendida: true,
      }),
    );
    await vi.waitFor(() => expect(pagina.text()).toContain('Zenda suspendió esta cuenta'));
  });

  it('un negocio que no existe lo dice, con el camino de vuelta', async () => {
    simularBackend(fetchFalso, {
      'GET /plataforma/negocios/n2': () => {
        throw errorDelApi(404, 'NEGOCIO_NO_EXISTE');
      },
    });
    const pagina = await mountSuspended(PaginaFicha);

    await vi.waitFor(() => expect(pagina.text()).toContain('Ese negocio ya no existe.'));
    expect(pagina.text()).toContain('Ver los negocios');
  });
});

describe('crear un negocio desde la consola', () => {
  /** @param {import('@vue/test-utils').VueWrapper} formulario */
  async function llenar(formulario) {
    await formulario.find('input[name="nombre"]').setValue('  Arepas Doña Rosa ');
    await formulario.find('input[name="nit"]').setValue('901555444');
    await formulario.find('input[name="nombreDueno"]').setValue('Rosa Pérez');
    await formulario.find('input[name="email"]').setValue('Rosa@Arepas.test');
    await formulario.find('input[name="contrasena"]').setValue('clave segura 1');
  }

  it('envía el negocio, su dueño y el plan que prueba (Restaurante por defecto)', async () => {
    simularBackend(fetchFalso, {
      'GET /plataforma/planes': () => PLANES,
      'POST /plataforma/negocios': () => ficha({ id: 'n9', nombre: 'Arepas Doña Rosa' }),
    });
    const formulario = await mountSuspended(FormularioNuevoNegocio);
    await vi.waitFor(() =>
      expect(radioDelPlan(formulario, 'restaurante')?.attributes('aria-checked')).toBe('true'),
    );
    // Solo los planes que se ofrecen a los restaurantes, con lo que pagaría después de la prueba.
    expect(formulario.find('button[role="radio"][value="viejo"]').exists()).toBe(false);
    expect(formulario.find('button[role="radio"][value="super"]').exists()).toBe(false);
    expect(formulario.text()).toContain('Luego $ 70.000 al mes');

    await llenar(formulario);
    await radioDelPlan(formulario, 'esencial')?.trigger('click');
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() => expect(formulario.emitted('creado')).toHaveLength(1));
    expect(llamadasA('POST', '/plataforma/negocios')[0][1].body).toEqual({
      tipoNegocio: 'restaurante',
      negocio: {
        nombre: 'Arepas Doña Rosa',
        nit: '901555444',
        ciudad: undefined,
        regimenImpuesto: 'responsable_inc',
      },
      dueno: { nombre: 'Rosa Pérez', email: 'rosa@arepas.test', contrasena: 'clave segura 1' },
      plan: 'esencial',
    });
  });

  it('un supermercado se crea en SuperZenda, con sus planes y sin impuesto al consumo', async () => {
    simularBackend(fetchFalso, {
      'GET /plataforma/planes': () => PLANES,
      'POST /plataforma/negocios': () => ficha({ id: 'n9', nombre: 'Arepas Doña Rosa' }),
    });
    const formulario = await mountSuspended(FormularioNuevoNegocio);
    await vi.waitFor(() => expect(radioDelPlan(formulario, 'esencial')?.exists()).toBe(true));

    await formulario.find('button[role="radio"][value="supermercado"]').trigger('click');
    // Sus planes, con el inicial (Super) elegido; los de los restaurantes ya no salen.
    await vi.waitFor(() =>
      expect(radioDelPlan(formulario, 'super')?.attributes('aria-checked')).toBe('true'),
    );
    expect(formulario.find('button[role="radio"][value="esencial"]').exists()).toBe(false);
    // Empieza sin factura electrónica, y el impuesto al consumo no se ofrece.
    expect(
      formulario.find('button[role="radio"][value="no_responsable"]').attributes('aria-checked'),
    ).toBe('true');
    expect(formulario.find('button[role="radio"][value="responsable_inc"]').exists()).toBe(false);

    await llenar(formulario);
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() => expect(formulario.emitted('creado')).toHaveLength(1));
    expect(llamadasA('POST', '/plataforma/negocios')[0][1].body).toMatchObject({
      tipoNegocio: 'supermercado',
      negocio: { regimenImpuesto: 'no_responsable' },
      plan: 'super',
    });
  });

  it('un NIT que ya está registrado se marca en su campo', async () => {
    simularBackend(fetchFalso, {
      'GET /plataforma/planes': () => PLANES,
      'POST /plataforma/negocios': () => {
        throw errorDelApi(409, 'NIT_YA_REGISTRADO');
      },
    });
    const formulario = await mountSuspended(FormularioNuevoNegocio);
    await vi.waitFor(() => expect(radioDelPlan(formulario, 'esencial')?.exists()).toBe(true));

    await llenar(formulario);
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() =>
      expect(formulario.text()).toContain('Ya hay un negocio registrado con ese NIT.'),
    );
    expect(formulario.emitted('creado')).toBeUndefined();
  });
});
