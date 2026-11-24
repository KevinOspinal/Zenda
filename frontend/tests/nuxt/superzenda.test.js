// @ts-check
// Pruebas de las pantallas de un supermercado (SuperZenda) con un backend simulado: lo que es
// solo de los restaurantes (mesas, cocina, opciones de los platos, propina, meseros) no se ve
// ni se le pide al API, y la marca dice SuperZenda.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FormularioUsuario from '~/components/admin/FormularioUsuario.vue';
import LogoZenda from '~/components/comunes/LogoZenda.vue';
import PanelCuenta from '~/components/pedidos/PanelCuenta.vue';
import PaginaConfiguracion from '~/pages/admin/configuracion.vue';
import PaginaMenu from '~/pages/admin/menu.vue';
import { useMesasStore } from '~/stores/mesas.js';
import { useSesionStore } from '~/stores/sesion.js';
import { simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

/**
 * Llamadas al backend simulado con su método: "GET /mesas".
 * @returns {string[]}
 */
const llamadas = () =>
  fetchFalso.mock.calls.map(([ruta, opciones]) => `${opciones?.method ?? 'GET'} ${ruta}`);

const EL_AHORRO = Object.freeze({
  id: 'n7',
  nombre: 'Supermercado El Ahorro',
  nit: '900777888',
  regimenImpuesto: 'no_responsable',
  tipoNegocio: /** @type {const} */ ('supermercado'),
  propinaSugerida: '0',
  valorDomicilio: '0',
});

/** @param {'administrador_zenda' | 'dueno' | 'cajero'} rol */
function sesionEnElSupermercado(rol) {
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Marta', email: 'marta@elahorro.test', rol };
  sesion.negocio = { ...EL_AHORRO };
}

beforeEach(() => {
  fetchFalso.mockReset();
  sesionEnElSupermercado('dueno');
});

describe('SuperZenda', () => {
  it('el logo dice SuperZenda en un supermercado y Zenda en un restaurante', async () => {
    const delSuper = await mountSuspended(LogoZenda, { props: { nicho: 'supermercado' } });
    expect(delSuper.text()).toBe('SuperZenda');
    const delRestaurante = await mountSuspended(LogoZenda);
    expect(delRestaurante.text()).toBe('Zenda');
  });

  it('sus productos no tienen opciones: no se piden ni sale la pestaña', async () => {
    simularBackend(fetchFalso, {
      'GET /categorias': () => [],
      // El catálogo de un supermercado se busca por páginas.
      'GET /productos/buscar': () => ({
        productos: [],
        total: 0,
        pagina: 1,
        porPagina: 50,
        paginas: 0,
      }),
    });
    const pagina = await mountSuspended(PaginaMenu);

    await vi.waitFor(() => expect(pagina.text()).toContain('Aún no hay productos'));
    expect(llamadas()).not.toContain('GET /grupos-opciones');
    expect(pagina.text()).not.toContain('Opciones');
  });

  it('las mesas no se le piden al API: un supermercado no tiene', async () => {
    const mesas = useMesasStore();
    await mesas.cargar();

    expect(mesas.estadoCarga).toBe('listo');
    expect(mesas.lista).toEqual([]);
    expect(llamadas()).not.toContain('GET /mesas');
  });

  it('sus cuentas solo pueden ser de dueño, administrador, supervisor o cajero', async () => {
    sesionEnElSupermercado('administrador_zenda');
    const formulario = await mountSuspended(FormularioUsuario);

    const roles = formulario
      .findAll('button[role="radio"]')
      .map((radio) => radio.attributes('value'));
    expect(roles).toEqual(['dueno', 'administrador', 'supervisor', 'cajero']);
    // Una cuenta nueva empieza como cajero.
    expect(formulario.find('button[role="radio"][value="cajero"]').attributes('aria-checked')).toBe(
      'true',
    );
  });

  it('la cuenta de una venta se cobra: sin enviar a cocina ni precuenta', async () => {
    sesionEnElSupermercado('cajero');
    const cuenta = await mountSuspended(PanelCuenta, {
      props: {
        pedidoId: 'p1',
        items: [
          {
            id: 'i1',
            cantidad: '2',
            precioUnitario: '5600',
            estadoCocina: 'pendiente',
            producto: { nombre: 'Arroz blanco 1 kg' },
          },
        ],
        total: '11200',
        estadoPedido: 'abierto',
        puedeCobrar: true,
      },
    });

    expect(cuenta.text()).toContain('Cobrar');
    expect(cuenta.text()).not.toContain('Enviar a cocina');
    expect(cuenta.text()).not.toContain('Imprimir precuenta');
    // El estado de cocina de cada producto tampoco se muestra.
    expect(cuenta.text()).not.toContain('Pendiente');
  });

  it('su configuración no tiene propina ni domicilio', async () => {
    simularBackend(fetchFalso, { 'GET /negocios/actual': () => EL_AHORRO });
    const pagina = await mountSuspended(PaginaConfiguracion);

    await vi.waitFor(() => expect(pagina.text()).toContain('Supermercado El Ahorro'));
    expect(pagina.text()).not.toContain('Propina sugerida');
    expect(pagina.text()).not.toContain('Valor del domicilio');
  });
});
