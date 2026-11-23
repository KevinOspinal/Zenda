// @ts-check
// Pruebas del historial de la consola de Zenda, con un backend simulado: los registros por día
// en frases, el detalle al abrirlo, los enlaces a lo que cambió y los filtros que se envían.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PaginaHistorial from '~/pages/consola/historial.vue';
import { useSesionConsolaStore } from '~/stores/sesionConsola.js';
import { CUENTA_ZENDA, simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

/** Hoy a las 10 a. m. en Colombia, para que el registro caiga en "Hoy". */
const hoyALas = (/** @type {number} */ hora) => {
  const fecha = new Date();
  const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(fecha);
  return new Date(`${dia}T${String(hora).padStart(2, '0')}:00:00-05:00`).toISOString();
};

const REGISTROS = [
  {
    id: '3',
    fecha: hoyALas(11),
    accion: 'editar_plan',
    entidad: 'planes',
    entidadId: 'restaurante',
    entidadNombre: 'Restaurante',
    detalle: { antes: { precioMensual: '120000' }, despues: { precioMensual: '130000' } },
    cuenta: { id: 'z2', nombre: 'Sara Gómez' },
  },
  {
    id: '2',
    fecha: hoyALas(10),
    accion: 'registrar_pago_suscripcion',
    entidad: 'tenants',
    entidadId: 'n1',
    entidadNombre: 'La Industria',
    detalle: { nota: 'Nequi' },
    cuenta: { id: 'z1', nombre: 'Kevin Acevedo' },
  },
  {
    id: '1',
    fecha: '2026-01-15T15:00:00.000Z',
    accion: 'crear_negocio',
    entidad: 'tenants',
    entidadId: 'n9',
    entidadNombre: null,
    detalle: { nombre: 'Cerrado', nit: '900000001', plan: 'esencial' },
    cuenta: { id: 'z1', nombre: 'Kevin Acevedo' },
  },
];

/** Las consultas que recibió el backend simulado. */
const consultas = () =>
  fetchFalso.mock.calls
    .filter(([ruta]) => ruta === '/plataforma/historial')
    .map(([, opciones]) => opciones.query ?? opciones.params ?? {});

beforeEach(() => {
  fetchFalso.mockReset();
  const consola = useSesionConsolaStore();
  consola.tokenAcceso = 'consola-acceso-1';
  consola.cuenta = CUENTA_ZENDA;
  consola.estado = 'activa';
});

describe('historial de la consola', () => {
  it('cuenta quién hizo qué, por día, y lleva a lo que cambió', async () => {
    simularBackend(fetchFalso, { 'GET /plataforma/historial': () => ({ registros: REGISTROS }) });
    const pagina = await mountSuspended(PaginaHistorial);

    await vi.waitFor(() => expect(pagina.text()).toContain('Sara Gómez editó el plan'));
    expect(pagina.text()).toContain('Kevin Acevedo registró un pago de La Industria');
    // Dos días: hoy y el 15 de enero.
    const dias = pagina.findAll('h2').map((titulo) => titulo.text());
    expect(dias).toHaveLength(2);
    expect(dias[0]).toBe('Hoy');
    // Con el año si no es el de hoy.
    expect(dias[1]).toMatch(/^jueves 15 de enero/);
    // Lo que cambió lleva a su página; lo que ya no existe lo dice, sin enlace.
    expect(pagina.find('a[href="/consola/negocios/n1"]').text()).toBe('La Industria');
    expect(pagina.find('a[href="/consola/planes"]').text()).toBe('Restaurante');
    expect(pagina.text()).toContain('creó el negocio Cerrado (ya no existe)');
    expect(pagina.find('a[href="/consola/negocios/n9"]').exists()).toBe(false);
  });

  it('el detalle se abre con lo de antes y lo de ahora', async () => {
    simularBackend(fetchFalso, { 'GET /plataforma/historial': () => ({ registros: REGISTROS }) });
    const pagina = await mountSuspended(PaginaHistorial);
    await vi.waitFor(() => expect(pagina.text()).toContain('Sara Gómez'));

    expect(pagina.text()).not.toContain('Precio mensual');
    const ver = pagina.findAll('button').find((boton) => boton.text() === 'Ver detalle');
    expect(ver?.attributes('aria-expanded')).toBe('false');
    await ver?.trigger('click');

    expect(ver?.attributes('aria-expanded')).toBe('true');
    expect(pagina.text()).toContain('Precio mensual');
    expect(pagina.text()).toContain('Antes: $ 120.000');
    expect(pagina.text()).toContain('Ahora: $ 130.000');
  });

  it('los filtros piden al API solo lo que corresponde', async () => {
    simularBackend(fetchFalso, { 'GET /plataforma/historial': () => ({ registros: REGISTROS }) });
    const pagina = await mountSuspended(PaginaHistorial);
    await vi.waitFor(() => expect(consultas()).toHaveLength(1));
    expect(consultas()[0]).toEqual({});

    const vm = /** @type {any} */ (pagina.vm);
    vm.tipo = 'planes';
    await vi.waitFor(() => expect(consultas()).toHaveLength(2));
    expect(consultas()[1]).toEqual({ entidad: 'planes' });

    vm.tipo = 'pagos';
    vm.cuentaId = 'z1';
    vm.desde = '2026-11-01';
    await vi.waitFor(() =>
      expect(consultas().at(-1)).toEqual({
        accion: 'registrar_pago_suscripcion',
        cuentaId: 'z1',
        desde: '2026-11-01',
      }),
    );
    // Las cuentas que ya aparecieron siguen en el filtro.
    expect(vm.opcionesCuenta.map((/** @type {any} */ opcion) => opcion.label)).toEqual([
      'Todas las cuentas',
      'Kevin Acevedo',
      'Sara Gómez',
    ]);
  });

  it('sin registros con los filtros, ofrece limpiarlos', async () => {
    simularBackend(fetchFalso, { 'GET /plataforma/historial': () => ({ registros: [] }) });
    const pagina = await mountSuspended(PaginaHistorial);
    await vi.waitFor(() => expect(pagina.text()).toContain('Aún no hay nada en el historial'));

    /** @type {any} */ (pagina.vm).tipo = 'cuentas';
    await vi.waitFor(() => expect(pagina.text()).toContain('Nada con estos filtros'));
    expect(pagina.text()).toContain('Limpiar filtros');
  });
});
