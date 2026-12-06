// @ts-check
// Pruebas de la mercancía de SuperZenda con un backend simulado: registrar una compra
// escaneando (con su clave de idempotencia y el borrador guardado en el equipo) y contar el
// inventario (escanear suma, lo que no controla inventario no entra, y las diferencias). En un
// restaurante el conteo es una lista donde se escribe cuánto hay.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { useNuxtApp } from '#imports';
import { setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RegistrarCompra from '~/components/compras/RegistrarCompra.vue';
import ContarInventario from '~/components/inventario/ContarInventario.vue';
import { useSesionStore } from '~/stores/sesion.js';
import { errorDelApi, simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

const EL_AHORRO = { id: 'n7', nombre: 'El Ahorro', tipoNegocio: 'supermercado' };
const ARROZ = {
  id: 'arroz',
  nombre: 'Arroz Diana 500 g',
  unidad: 'unidad',
  precio: '3200',
  costo: '2500.00',
  controlaStock: true,
};
const BOLSA = { ...ARROZ, id: 'bolsa', nombre: 'Bolsa', controlaStock: false };
const PROVEEDOR = { id: 'pv1', nombre: 'Distribuidora La Montaña', plazoDias: 30, activo: true };

/** Cuerpo de la última llamada a una ruta. */
const cuerpoDe = (/** @type {string} */ llamada) =>
  fetchFalso.mock.calls.findLast(
    ([ruta, opciones]) => `${opciones?.method ?? 'GET'} ${ruta}` === llamada,
  )?.[1]?.body;

/** Escanea un código en el campo de escaneo. */
async function escanear(/** @type {any} */ pantalla, /** @type {string} */ codigo) {
  const campo = pantalla.find('input[name="escaneo"]');
  await campo.setValue(codigo);
  await campo.element.form.dispatchEvent(new Event('submit'));
  await flushPromises();
}

/** Botón de la pantalla por su texto. */
function boton(/** @type {any} */ pantalla, /** @type {string} */ texto) {
  return /** @type {HTMLButtonElement} */ (
    pantalla
      .findAll('button')
      .map((/** @type {any} */ uno) => uno.element)
      .find((/** @type {HTMLButtonElement} */ uno) => uno.textContent?.includes(texto))
  );
}

/** Botón de la última ventana abierta por su texto. */
function botonDeLaVentana(/** @type {string} */ texto) {
  const ventana = [...document.querySelectorAll('[role="dialog"]')].at(-1);
  return /** @type {HTMLButtonElement} */ (
    [...(ventana?.querySelectorAll('button') ?? [])].find((uno) => uno.textContent?.includes(texto))
  );
}

beforeEach(() => {
  setActivePinia(useNuxtApp().$pinia);
  localStorage.clear();
  fetchFalso.mockReset();
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Marta', email: 'marta@elahorro.test', rol: 'dueno' };
  sesion.negocio = /** @type {any} */ ({ ...EL_AHORRO });
});

describe('registrar una compra', () => {
  it('escanear agrega con el último costo, y se envía con su clave de idempotencia', async () => {
    // El proveedor ya estaba elegido en el borrador guardado en el equipo.
    localStorage.setItem(
      'zenda:compra-en-curso',
      JSON.stringify({ tenantId: 'n7', claveIdempotencia: 'clave-1', proveedorId: 'pv1' }),
    );
    simularBackend(fetchFalso, {
      'GET /proveedores': () => [PROVEEDOR],
      'GET /productos/codigo/7702': () => ({ ...ARROZ }),
      'POST /compras': () => ({
        compra: {
          id: 'cmp1',
          total: '30000.00',
          estado: 'pagada',
          proveedor: { nombre: PROVEEDOR.nombre },
          items: [{ id: 'i1' }],
        },
        repetida: false,
        sinInventario: [],
        costosCambiados: [],
      }),
    });
    const pantalla = await mountSuspended(RegistrarCompra);
    await flushPromises();

    await escanear(pantalla, '12*7702');
    expect(pantalla.text()).toContain('Arroz Diana 500 g en la compra');

    boton(pantalla, 'Registrar compra').click();
    await flushPromises();
    expect(cuerpoDe('POST /compras')).toEqual({
      claveIdempotencia: 'clave-1',
      proveedorId: 'pv1',
      formaPago: 'contado',
      items: [{ productoId: 'arroz', cantidad: '12', costoUnitario: '2500' }],
    });
    expect(pantalla.text()).toContain('Compra registrada');
    // La siguiente compra empieza vacía y con otra clave.
    await flushPromises();
    const borrador = JSON.parse(localStorage.getItem('zenda:compra-en-curso') ?? '{}');
    expect(borrador.lineas).toEqual([]);
    expect(borrador.claveIdempotencia).not.toBe('clave-1');
    pantalla.unmount();
  });

  it('sin proveedor no se puede registrar; un código que no existe se avisa', async () => {
    simularBackend(fetchFalso, {
      'GET /proveedores': () => [PROVEEDOR],
      'GET /productos/codigo/999': () => {
        throw errorDelApi(404, 'PRODUCTO_NO_ENCONTRADO');
      },
    });
    const pantalla = await mountSuspended(RegistrarCompra);
    await flushPromises();
    expect(boton(pantalla, 'Registrar compra').disabled).toBe(true);
    expect(pantalla.text()).toContain('Elige el proveedor');

    await escanear(pantalla, '999');
    expect(pantalla.text()).toContain('Ningún producto tiene el código 999');
    pantalla.unmount();
  });
});

describe('contar el inventario', () => {
  it('cada escaneo suma uno y al terminar se ven las diferencias', async () => {
    simularBackend(fetchFalso, {
      'GET /productos/codigo/7702': () => ({ ...ARROZ }),
      'POST /inventario/conteos': () => ({
        contados: 1,
        ajustados: 1,
        items: [
          { productoId: 'arroz', nombre: ARROZ.nombre, antes: '5', contado: '2', diferencia: '-3' },
        ],
      }),
    });
    const pantalla = await mountSuspended(ContarInventario);
    await escanear(pantalla, '7702');
    await escanear(pantalla, '7702');
    expect(pantalla.text()).toContain('Arroz Diana 500 g: 2');

    boton(pantalla, 'Terminar conteo').click();
    await flushPromises();
    botonDeLaVentana('Ajustar existencias').click();
    await flushPromises();
    expect(cuerpoDe('POST /inventario/conteos')).toEqual({
      items: [{ productoId: 'arroz', contado: '2' }],
    });
    expect(pantalla.text()).toContain('Se ajustaron 1 de 1 productos');
    expect(pantalla.text()).toContain('Sistema 5 · Contado 2');
    pantalla.unmount();
  });

  it('lo que no controla inventario no entra al conteo', async () => {
    simularBackend(fetchFalso, { 'GET /productos/codigo/111': () => ({ ...BOLSA }) });
    const pantalla = await mountSuspended(ContarInventario);
    await escanear(pantalla, '111');
    expect(pantalla.text()).toContain('Bolsa no controla inventario');
    expect(boton(pantalla, 'Terminar conteo').disabled).toBe(true);
    pantalla.unmount();
  });
});

describe('contar el inventario en un restaurante', () => {
  beforeEach(() => {
    setActivePinia(useNuxtApp().$pinia);
    localStorage.clear();
    fetchFalso.mockReset();
    const sesion = useSesionStore();
    sesion.usuario = { id: 'd1', nombre: 'Dueña', email: 'd@x.test', rol: 'dueno' };
    sesion.negocio = /** @type {any} */ ({
      id: 'n8',
      nombre: 'La Parrilla',
      tipoNegocio: 'restaurante',
    });
  });

  it('se escribe cuánto hay en la lista; lo vacío no se cuenta', async () => {
    simularBackend(fetchFalso, {
      'GET /inventario': () => [
        { id: 'corona', nombre: 'Corona', stock: '23', activo: true, unidad: 'unidad' },
        { id: 'club', nombre: 'Club Colombia', stock: '12', activo: true, unidad: 'unidad' },
      ],
      'GET /categorias': () => [],
      'GET /productos': () => [],
      'POST /inventario/conteos': () => ({
        contados: 1,
        ajustados: 1,
        items: [
          { productoId: 'corona', nombre: 'Corona', antes: '23', contado: '20', diferencia: '-3' },
        ],
      }),
    });
    const pantalla = await mountSuspended(ContarInventario);
    await flushPromises();

    // Es a ciegas: no se ve lo que dice el sistema.
    expect(pantalla.text()).toContain('Club Colombia');
    expect(pantalla.text()).not.toContain('23');
    expect(pantalla.find('input[name="escaneo"]').exists()).toBe(false);

    await pantalla.find('#contar-corona').setValue('20');
    await flushPromises();
    expect(boton(pantalla, 'Terminar conteo').disabled).toBe(false);

    boton(pantalla, 'Terminar conteo').click();
    await flushPromises();
    botonDeLaVentana('Ajustar existencias').click();
    await flushPromises();
    expect(cuerpoDe('POST /inventario/conteos')).toEqual({
      items: [{ productoId: 'corona', contado: '20' }],
    });
    expect(pantalla.text()).toContain('Sistema 23 · Contado 20');
    pantalla.unmount();
  });

  it('una cantidad con decimales en algo que va por unidades no deja terminar', async () => {
    simularBackend(fetchFalso, {
      'GET /inventario': () => [
        { id: 'corona', nombre: 'Corona', stock: '23', activo: true, unidad: 'unidad' },
      ],
      'GET /categorias': () => [],
      'GET /productos': () => [],
    });
    const pantalla = await mountSuspended(ContarInventario);
    await flushPromises();

    await pantalla.find('#contar-corona').setValue('2,5');
    await flushPromises();
    expect(pantalla.text()).toContain('Sin decimales: va por unidades');
    expect(boton(pantalla, 'Terminar conteo').disabled).toBe(true);

    // Borrarlo lo saca del conteo.
    await pantalla.find('#contar-corona').setValue('');
    await flushPromises();
    expect(pantalla.text()).toContain('Productos contados0');
    pantalla.unmount();
  });
});
