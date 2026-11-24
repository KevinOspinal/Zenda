// @ts-check
// Pruebas de los planes en la consola de Zenda, con un backend simulado:
// - la pantalla: los que se ofrecen y los archivados aparte; el plan por defecto no se archiva;
//   archivar pide confirmación;
// - el formulario: la clave se sugiere con el nombre, solo se envía lo que cambió y un cambio
//   que les llega a los negocios se confirma antes de guardarlo.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FormularioPlan from '~/components/consola/FormularioPlan.vue';
import PaginaPlanes from '~/pages/consola/planes.vue';
import { usePlanesConsolaStore } from '~/stores/planesConsola.js';
import { useSesionConsolaStore } from '~/stores/sesionConsola.js';
import { CUENTA_ZENDA, errorDelApi, simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

/**
 * Un plan como lo entrega GET /plataforma/planes.
 * @param {Partial<import('~/stores/planesConsola.js').PlanDeLaConsola>} cambios
 * @returns {import('~/stores/planesConsola.js').PlanDeLaConsola}
 */
const plan = (cambios) => ({
  clave: 'restaurante',
  nombre: 'Restaurante',
  descripcion: 'Restaurantes con meseros, cocina y domicilios',
  precioMensual: '120000',
  precioAnual: '1200000',
  maxUsuarios: 10,
  modulos: ['domicilios', 'avisos_mesero', 'inventario'],
  archivado: false,
  orden: 2,
  negocios: 12,
  creadoEn: '2026-11-01T15:00:00.000Z',
  actualizadoEn: '2026-11-01T15:00:00.000Z',
  ...cambios,
});

const ESENCIAL = plan({
  clave: 'esencial',
  nombre: 'Esencial',
  precioMensual: '70000',
  precioAnual: '700000',
  maxUsuarios: 3,
  modulos: [],
  orden: 1,
  negocios: 1,
});
const RESTAURANTE = plan({});
const VIEJO = plan({ clave: 'viejo', nombre: 'Plan viejo', archivado: true, negocios: 2 });

const CATALOGO = {
  planes: [ESENCIAL, RESTAURANTE, VIEJO],
  modulos: [{ clave: 'domicilios', nombre: 'Domicilios', descripcion: 'Pedidos a domicilio' }],
};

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

/**
 * El botón con ese texto dentro de un componente montado.
 * @param {import('@vue/test-utils').VueWrapper<any>} envoltorio
 * @param {string} texto
 */
const boton = (envoltorio, texto) =>
  envoltorio.findAll('button').find((uno) => uno.text() === texto);

beforeEach(() => {
  fetchFalso.mockReset();
  document.body.querySelectorAll('[role="dialog"]').forEach((dialogo) => dialogo.remove());
  const consola = useSesionConsolaStore();
  consola.tokenAcceso = 'consola-acceso-1';
  consola.cuenta = CUENTA_ZENDA;
  consola.estado = 'activa';
  const planes = usePlanesConsolaStore();
  planes.planes = [];
  planes.estadoCarga = 'sin_cargar';
});

describe('pantalla de planes', () => {
  it('muestra los que se ofrecen y, aparte, los archivados', async () => {
    simularBackend(fetchFalso, { 'GET /plataforma/planes': () => CATALOGO });
    const pagina = await mountSuspended(PaginaPlanes);

    await vi.waitFor(() => expect(pagina.text()).toContain('Restaurante'));
    const tarjetas = pagina.findAll('article');
    expect(tarjetas.map((tarjeta) => tarjeta.find('h3').text())).toEqual([
      'Esencial',
      'Restaurante',
      'Plan viejo',
    ]);
    expect(pagina.text()).toContain('Archivados');
    expect(tarjetas[0].text()).toContain('1 negocio');
    expect(tarjetas[1].text()).toContain('12 negocios');
    expect(tarjetas[1].text()).toContain('Hasta 10 usuarios');
    // El plan por defecto lo dice y no se archiva; el archivado se puede volver a ofrecer.
    expect(tarjetas[1].text()).toContain('Por defecto');
    expect(tarjetas[1].text()).not.toContain('Archivar');
    expect(tarjetas[0].text()).toContain('Archivar');
    expect(tarjetas[2].text()).toContain('Volver a ofrecer');
  });

  it('una pestaña por tipo de negocio: los planes de SuperZenda van aparte', async () => {
    const SUPER = plan({
      clave: 'super',
      nombre: 'Super',
      modulos: ['inventario'],
      tipoNegocio: 'supermercado',
      negocios: 1,
    });
    simularBackend(fetchFalso, {
      'GET /plataforma/planes': () => ({ ...CATALOGO, planes: [...CATALOGO.planes, SUPER] }),
    });
    const pagina = await mountSuspended(PaginaPlanes);
    await vi.waitFor(() => expect(pagina.findAll('article')).toHaveLength(3));
    expect(pagina.findAll('article h3').map((titulo) => titulo.text())).not.toContain('Super');

    await pagina.find('[role="tab"][id$="-trigger-supermercado"]').trigger('mousedown');
    await vi.waitFor(() =>
      expect(pagina.findAll('article h3').map((titulo) => titulo.text())).toEqual(['Super']),
    );
    // Su plan inicial tampoco se archiva, y solo lista los módulos de un supermercado.
    const tarjeta = pagina.find('article');
    expect(tarjeta.text()).toContain('Por defecto');
    expect(tarjeta.text()).not.toContain('Domicilios');
  });

  it('archivar pide confirmación y lo pasa a los archivados', async () => {
    simularBackend(fetchFalso, {
      'GET /plataforma/planes': () => CATALOGO,
      'PATCH /plataforma/planes/esencial': () => ({ ...ESENCIAL, archivado: true }),
    });
    const pagina = await mountSuspended(PaginaPlanes);
    await vi.waitFor(() => expect(pagina.findAll('article')).toHaveLength(3));

    await boton(pagina, 'Archivar')?.trigger('click');
    const dialogo = await dialogoCon('¿Archivar Esencial?');
    expect(dialogo.textContent).toContain('El negocio que lo tiene lo conserva');
    expect(llamadasA('PATCH', '/plataforma/planes/esencial')).toHaveLength(0);

    [...dialogo.querySelectorAll('button')]
      .find((uno) => uno.textContent?.trim() === 'Archivar')
      ?.click();

    await vi.waitFor(() =>
      expect(llamadasA('PATCH', '/plataforma/planes/esencial')[0]?.[1].body).toEqual({
        archivado: true,
      }),
    );
    // Queda con los archivados, después de los que se ofrecen.
    await vi.waitFor(() =>
      expect(pagina.findAll('article h3').map((titulo) => titulo.text())).toEqual([
        'Restaurante',
        'Esencial',
        'Plan viejo',
      ]),
    );
  });
});

describe('formulario de un plan', () => {
  it('un cambio que les llega a los negocios se confirma antes de guardarlo', async () => {
    simularBackend(fetchFalso, {
      'PATCH /plataforma/planes/restaurante': () => plan({ precioMensual: '130000' }),
    });
    const formulario = await mountSuspended(FormularioPlan, { props: { plan: RESTAURANTE } });

    // La clave no se cambia.
    expect(formulario.find('input[name="clave"]').attributes('disabled')).toBeDefined();
    await formulario.find('input[name="precioMensual"]').setValue('130.000');
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() => expect(formulario.text()).toContain('Esto les llega a 12 negocios'));
    expect(formulario.text()).toContain('Precio mensual: $ 120.000 → $ 130.000');
    expect(llamadasA('PATCH', '/plataforma/planes/restaurante')).toHaveLength(0);

    // "Sí, guardar" es el botón que envía el formulario, ya confirmado.
    expect(boton(formulario, 'Sí, guardar')?.attributes('type')).toBe('submit');
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() => expect(formulario.emitted('guardado')).toHaveLength(1));
    expect(llamadasA('PATCH', '/plataforma/planes/restaurante')[0][1].body).toEqual({
      precioMensual: '130000',
    });
    expect(formulario.emitted('guardado')?.[0][1]).toBe(12);
    expect(llamadasA('PATCH', '/plataforma/planes/restaurante')).toHaveLength(1);
  });

  it('cambiar solo para quién es no les llega a los negocios: guarda sin preguntar', async () => {
    simularBackend(fetchFalso, {
      'PATCH /plataforma/planes/restaurante': () => plan({ descripcion: 'Para todos' }),
    });
    const formulario = await mountSuspended(FormularioPlan, { props: { plan: RESTAURANTE } });

    // Sin cambios, no se puede guardar.
    expect(boton(formulario, 'Guardar')?.attributes('disabled')).toBeDefined();
    await formulario.find('textarea[name="descripcion"]').setValue('Para todos');
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() => expect(formulario.emitted('guardado')).toHaveLength(1));
    expect(llamadasA('PATCH', '/plataforma/planes/restaurante')[0][1].body).toEqual({
      descripcion: 'Para todos',
    });
    expect(formulario.emitted('guardado')?.[0][1]).toBe(0);
  });

  it('al crear, sugiere la clave con el nombre y envía el plan completo', async () => {
    simularBackend(fetchFalso, {
      'POST /plataforma/planes': () => plan({ clave: 'cafeteria', nombre: 'Cafetería' }),
    });
    const formulario = await mountSuspended(FormularioPlan);

    await formulario.find('input[name="nombre"]').setValue('Cafetería Pro');
    expect(
      /** @type {HTMLInputElement} */ (formulario.find('input[name="clave"]').element).value,
    ).toBe('cafeteria_pro');
    // Una clave escrita a mano ya no sigue al nombre.
    await formulario.find('input[name="clave"]').setValue('cafeteria');
    await formulario.find('input[name="nombre"]').setValue('Cafetería');
    expect(
      /** @type {HTMLInputElement} */ (formulario.find('input[name="clave"]').element).value,
    ).toBe('cafeteria');

    await formulario.find('input[name="precioMensual"]').setValue('70.000');
    // El anual de costumbre (10 meses), con un toque.
    await boton(formulario, 'Usar 10 meses: $ 700.000')?.trigger('click');
    await formulario.find('input[name="maxUsuarios"]').setValue('3');
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() => expect(formulario.emitted('guardado')).toHaveLength(1));
    expect(llamadasA('POST', '/plataforma/planes')[0][1].body).toEqual({
      clave: 'cafeteria',
      nombre: 'Cafetería',
      precioMensual: '70000',
      precioAnual: '700000',
      maxUsuarios: 3,
      modulos: [],
      tipoNegocio: 'restaurante',
    });
  });

  it('un plan de SuperZenda solo ofrece los módulos de los supermercados', async () => {
    simularBackend(fetchFalso, {
      'POST /plataforma/planes': () => plan({ clave: 'super_mini', tipoNegocio: 'supermercado' }),
    });
    const formulario = await mountSuspended(FormularioPlan, {
      props: { tipoNegocio: 'supermercado' },
    });

    expect(formulario.text()).toContain('Plan de SuperZenda');
    // Sin domicilios ni avisos al mesero: un supermercado no los tiene.
    expect(formulario.text()).not.toContain('Domicilios');
    expect(formulario.text()).not.toContain('Avisos al mesero');
    expect(formulario.text()).toContain('Inventario');

    await formulario.find('input[name="nombre"]').setValue('Super mini');
    await formulario.find('input[name="precioMensual"]').setValue('90.000');
    await formulario.find('input[name="precioAnual"]').setValue('900.000');
    await formulario.find('input[name="maxUsuarios"]').setValue('4');
    // Un plan de SuperZenda dice cuántas cajas: sin el límite, no se guarda.
    expect(formulario.text()).toContain('Cajas ilimitadas');
    await formulario.find('form').trigger('submit');
    await vi.waitFor(() =>
      expect(formulario.text()).toContain('Escribe un número entero de 1 a 100'),
    );
    expect(llamadasA('POST', '/plataforma/planes')).toHaveLength(0);

    await formulario.find('input[name="maxCajas"]').setValue('2');
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() => expect(formulario.emitted('guardado')).toHaveLength(1));
    expect(llamadasA('POST', '/plataforma/planes')[0][1].body).toMatchObject({
      clave: 'super_mini',
      maxCajas: 2,
      tipoNegocio: 'supermercado',
    });
  });

  it('una clave que ya existe se marca en su campo', async () => {
    simularBackend(fetchFalso, {
      'POST /plataforma/planes': () => {
        throw errorDelApi(409, 'PLAN_YA_EXISTE');
      },
    });
    const formulario = await mountSuspended(FormularioPlan);

    await formulario.find('input[name="nombre"]').setValue('Pro');
    await formulario.find('input[name="precioMensual"]').setValue('200.000');
    await formulario.find('input[name="precioAnual"]').setValue('2.000.000');
    await formulario.findAll('button[role="switch"]')[0].trigger('click');
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() =>
      expect(formulario.text()).toContain('Ya hay un plan con esa clave (aunque esté archivado).'),
    );
    expect(llamadasA('POST', '/plataforma/planes')[0][1].body).toMatchObject({
      clave: 'pro',
      maxUsuarios: null,
    });
    expect(formulario.emitted('guardado')).toBeUndefined();
  });
});
