// @ts-check
// Pruebas del catálogo de un supermercado (SuperZenda) con un backend simulado: la lista por
// páginas con su precio por kilo, su código y lo que está por agotarse; la búsqueda en el API;
// importar desde Excel en dos pasos; cambiar precios en bloque y los datos de supermercado del
// formulario de producto (códigos que se escanean, costo y ganancia).
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FormularioProducto from '~/components/admin/FormularioProducto.vue';
import CambiarPreciosEnBloque from '~/components/productos/CambiarPreciosEnBloque.vue';
import CatalogoDelSupermercado from '~/components/productos/CatalogoDelSupermercado.vue';
import ImportarProductos from '~/components/productos/ImportarProductos.vue';
import { useCatalogoStore } from '~/stores/catalogo.js';
import { useSesionStore } from '~/stores/sesion.js';
import { simularBackend } from './ayudantes.js';

const { fetchFalso } = vi.hoisted(() => ({ fetchFalso: vi.fn() }));
mockNuxtImport('$fetch', () => fetchFalso);

const TIPO_EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const CATEGORIAS = [
  { id: 'c1', nombre: 'Granos', orden: 0 },
  { id: 'c2', nombre: 'Frutas y verduras', orden: 1 },
];
const ARROZ = {
  id: 'p1',
  categoriaId: 'c1',
  nombre: 'Arroz blanco 1 kg',
  descripcion: null,
  precio: '5600',
  tipoImpuesto: 'exento',
  controlaStock: true,
  stock: '8',
  activo: true,
  plu: null,
  unidad: 'unidad',
  marca: 'Campo Verde',
  costo: '4350',
  stockMinimo: '10',
  gruposOpciones: [],
  codigos: ['7709990000016', '7709990000023'],
};
const BANANO = {
  ...ARROZ,
  id: 'p2',
  categoriaId: 'c2',
  nombre: 'Banano',
  precio: '3200',
  stock: '35.5',
  plu: '1',
  unidad: 'kilogramo',
  marca: null,
  costo: null,
  stockMinimo: null,
  codigos: [],
};

/** Texto de un componente con los espacios fijos como espacios normales. */
const textoDe = (/** @type {{ text(): string }} */ envoltura) =>
  envoltura.text().replace(/\u00a0/g, ' ');

/** Llamadas a una ruta del backend simulado, con sus opciones. */
const llamadasA = (/** @type {string} */ metodoYRuta) =>
  fetchFalso.mock.calls
    .filter(([ruta, opciones]) => `${opciones?.method ?? 'GET'} ${ruta}` === metodoYRuta)
    .map(([, opciones]) => opciones);

/**
 * Página de la búsqueda como la entrega el API.
 * @param {any[]} productos
 */
const pagina = (productos) => ({
  productos,
  total: productos.length,
  pagina: 1,
  porPagina: 50,
  paginas: productos.length ? 1 : 0,
});

beforeEach(() => {
  fetchFalso.mockReset();
  // El catálogo guarda sus filtros entre pantallas: cada prueba empieza sin ellos.
  const catalogo = useCatalogoStore();
  Object.assign(catalogo.filtros, { texto: '', categoriaId: '', estado: 'todos' });
  catalogo.pagina = 1;
  catalogo.estadoCarga = 'sin_cargar';
  catalogo.errorCarga = '';
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Marta', email: 'marta@elahorro.test', rol: 'dueno' };
  sesion.negocio = {
    id: 'n7',
    nombre: 'Supermercado El Ahorro',
    nit: '900777888',
    regimenImpuesto: 'no_responsable',
    tipoNegocio: 'supermercado',
  };
});

describe('catálogo', () => {
  it('muestra cada producto con su precio por kilo, su código, su ganancia y si está por agotarse', async () => {
    simularBackend(fetchFalso, {
      'GET /categorias': () => CATEGORIAS,
      'GET /productos/buscar': () => pagina([ARROZ, BANANO]),
    });
    const catalogo = await mountSuspended(CatalogoDelSupermercado);

    await vi.waitFor(() => expect(catalogo.text()).toContain('Arroz blanco 1 kg'));
    const texto = textoDe(catalogo);
    expect(texto).toContain('2 productos');
    expect(texto).toContain('7709990000016 +1');
    expect(texto).toContain('PLU 1');
    expect(texto).toContain('$ 3.200 / kg');
    expect(texto).toContain('35,5 kg');
    expect(texto).toContain('Gana 22,3 %');
    expect(catalogo.find('[aria-label="Por agotarse: 8\u00a0und"]').exists()).toBe(true);
  });

  it('busca en el API al escribir y vuelve a la primera página', async () => {
    simularBackend(fetchFalso, {
      'GET /categorias': () => CATEGORIAS,
      'GET /productos/buscar': (opciones) =>
        pagina(opciones.query.texto === 'frijol' ? [] : [ARROZ, BANANO]),
    });
    const catalogo = await mountSuspended(CatalogoDelSupermercado);
    await vi.waitFor(() => expect(catalogo.text()).toContain('Banano'));

    await catalogo.find('input[aria-label="Buscar productos"]').setValue('frijol');

    await vi.waitFor(() => expect(catalogo.text()).toContain('Ningún producto coincide'));
    expect(llamadasA('GET /productos/buscar').at(-1)?.query).toEqual({
      texto: 'frijol',
      pagina: 1,
      porPagina: 50,
    });
  });

  it('sin productos ofrece subirlos desde un Excel', async () => {
    simularBackend(fetchFalso, {
      'GET /categorias': () => [],
      'GET /productos/buscar': () => pagina([]),
    });
    const catalogo = await mountSuspended(CatalogoDelSupermercado);

    await vi.waitFor(() => expect(catalogo.text()).toContain('Aún no hay productos'));
    expect(catalogo.text()).toContain('Importar desde Excel');
  });
});

describe('importar desde Excel', () => {
  const resumen = (/** @type {'revisar' | 'aplicar'} */ modo) => ({
    modo,
    filas: 4,
    nuevos: 2,
    actualizados: 1,
    sinCambios: 0,
    conErrores: 1,
    categoriasNuevas: ['Endulzantes'],
    existenciasIgnoradas: 1,
    columnasIgnoradas: [],
    errores: [{ fila: 4, mensaje: 'Para crear el producto falta el precio' }],
    cambios: [
      { fila: 2, nombre: 'Panela 500 g', accion: 'nuevo', campos: [] },
      { fila: 3, nombre: 'Fríjol rojo 500 g', accion: 'actualizado', campos: ['precio', 'costo'] },
    ],
  });

  it('primero revisa el archivo y luego lo importa, con el mismo archivo', async () => {
    simularBackend(fetchFalso, {
      'POST /productos/importar': (opciones) => resumen(opciones.query.modo),
    });
    const importar = await mountSuspended(ImportarProductos);
    const archivo = new File(['xlsx'], 'productos.xlsx', { type: TIPO_EXCEL });

    const entrada = importar.find('input[type="file"]');
    Object.defineProperty(entrada.element, 'files', { value: [archivo] });
    await entrada.trigger('change');

    await vi.waitFor(() => expect(importar.text()).toContain('Filas con errores'));
    const [revision] = llamadasA('POST /productos/importar');
    expect(revision.query).toEqual({ modo: 'revisar' });
    expect(revision.body).toBe(archivo);
    expect(revision.headers['Content-Type']).toBe(TIPO_EXCEL);
    expect(importar.text()).toContain('Fila 4');
    expect(importar.text()).toContain('Endulzantes');
    expect(importar.text()).toContain('precio y costo');

    const boton = importar.findAll('button').find((b) => b.text() === 'Importar 3 productos');
    await boton?.trigger('click');

    await vi.waitFor(() => expect(importar.emitted('importado')).toBeTruthy());
    expect(llamadasA('POST /productos/importar')[1].query).toEqual({ modo: 'aplicar' });
    expect(importar.emitted('importado')?.[0]).toEqual([resumen('aplicar')]);
  });

  it('no envía un archivo que no es .xlsx', async () => {
    const importar = await mountSuspended(ImportarProductos);
    const entrada = importar.find('input[type="file"]');
    Object.defineProperty(entrada.element, 'files', {
      value: [new File(['a,b'], 'productos.csv', { type: 'text/csv' })],
    });
    await entrada.trigger('change');

    expect(importar.text()).toContain('Elige un archivo de Excel (.xlsx)');
    expect(fetchFalso).not.toHaveBeenCalled();
  });
});

describe('precios en bloque', () => {
  it('revisa cómo quedan y luego los aplica', async () => {
    simularBackend(fetchFalso, {
      'POST /productos/precios-en-bloque': (opciones) => ({
        aplicado: opciones.body.aplicar,
        revisados: 2,
        cambiados: 1,
        cambios: [
          { id: 'p2', nombre: 'Banano', precioAnterior: '3200.00', precioNuevo: '2900.00' },
        ],
      }),
    });
    const precios = await mountSuspended(CambiarPreciosEnBloque, {
      props: { categorias: CATEGORIAS, categoriaInicial: 'c2' },
    });

    await precios.find('button[role="radio"][value="bajar"]').trigger('click');
    await precios.find('input[inputmode="decimal"]').setValue('10');
    const revisar = precios.findAll('button').find((b) => b.text() === 'Revisar cambios');
    await revisar?.trigger('click');

    await vi.waitFor(() => expect(precios.text()).toContain('Cambian 1 de 2 productos'));
    expect(llamadasA('POST /productos/precios-en-bloque')[0].body).toEqual({
      categoriaId: 'c2',
      forma: 'porcentaje',
      cambio: '-10',
      redondeo: 50,
      aplicar: false,
    });
    expect(textoDe(precios)).toContain('$ 2.900');

    const aplicar = precios.findAll('button').find((b) => b.text() === 'Aplicar a 1 producto');
    await aplicar?.trigger('click');

    await vi.waitFor(() => expect(precios.emitted('aplicado')).toBeTruthy());
    expect(llamadasA('POST /productos/precios-en-bloque')[1].body.aplicar).toBe(true);
  });
});

describe('formulario de un producto de supermercado', () => {
  it('agrega los códigos con Enter (como la pistola) sin enviar el formulario', async () => {
    simularBackend(fetchFalso, {
      'POST /productos': (opciones) => ({ ...ARROZ, ...opciones.body }),
    });
    const formulario = await mountSuspended(FormularioProducto, {
      props: { categorias: CATEGORIAS, categoriaInicial: 'c1' },
    });

    const codigo = formulario.find('input[placeholder^="Escanea"]');
    await codigo.setValue('7709990000016');
    await codigo.trigger('keydown', { key: 'Enter' });
    await codigo.setValue('12');
    await codigo.trigger('keydown', { key: 'Enter' });

    expect(formulario.find('[aria-label="Códigos de barras"]').text()).toContain('7709990000016');
    expect(formulario.text()).toContain('"12" no es un código válido');
    expect(fetchFalso).not.toHaveBeenCalled();

    await codigo.setValue('');
    await formulario.find('input[placeholder="Arroz blanco 1 kg"]').setValue('Arroz blanco 1 kg');
    await formulario.find('input[aria-label="Precio"]').setValue('5600');
    await formulario.find('input[aria-label="Costo"]').setValue('4350');

    expect(textoDe(formulario)).toContain('Gana $ 1.250 en cada venta');

    await formulario.find('form').trigger('submit');

    await vi.waitFor(() => expect(formulario.emitted('guardado')).toBeTruthy());
    expect(llamadasA('POST /productos')[0].body).toMatchObject({
      nombre: 'Arroz blanco 1 kg',
      precio: '5600',
      codigos: ['7709990000016'],
      unidad: 'unidad',
      plu: null,
      marca: null,
      costo: '4350',
      stockMinimo: null,
      // En un supermercado, un producto nuevo controla inventario.
      controlaStock: true,
      // Y no es tecla rápida de la caja hasta que se marque.
      teclaRapida: false,
    });
  });

  it('se marca como tecla rápida de la caja', async () => {
    simularBackend(fetchFalso, {
      'PATCH /productos/pan': (opciones) => ({ ...ARROZ, id: 'pan', ...opciones.body }),
    });
    const formulario = await mountSuspended(FormularioProducto, {
      props: {
        categorias: CATEGORIAS,
        producto: { ...ARROZ, id: 'pan', nombre: 'Pan francés', precio: '500', codigos: [] },
      },
    });

    // El interruptor se encuentra por su etiqueta (el label apunta al botón).
    const etiqueta = formulario
      .findAll('label')
      .find((label) => label.text() === 'Tecla rápida en la caja');
    const tecla = formulario.find(`#${etiqueta?.attributes('for')}`);
    await tecla.trigger('click');
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() => expect(formulario.emitted('guardado')).toBeTruthy());
    expect(llamadasA('PATCH /productos/pan')[0].body).toMatchObject({ teclaRapida: true });
  });
});
