// @ts-check
// Pruebas de los productos de supermercado (SuperZenda, fase S1):
// - Códigos de barras y PLU que no se repiten en el negocio (sí entre negocios).
// - El costo solo lo ven quienes editan el menú.
// - Búsqueda por páginas sin tildes, por código y por PLU.
// - Cambio de precios en bloque con redondeo y auditoría.
// - Exportar e importar el catálogo en Excel, en dos pasos.
import { readSheet } from 'read-excel-file/node';
import request from 'supertest';
import writeExcelFile from 'write-excel-file/node';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import { TIPO_EXCEL } from '../src/modules/menu/excelDeProductos.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superAhorro;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let otroSuper;
let granos = '';
let fruver = '';

/**
 * @param {'get' | 'post' | 'patch'} metodo
 * @param {string} ruta
 * @param {string} encabezado
 * @param {Record<string, unknown>} [cuerpo]
 */
function llamar(metodo, ruta, encabezado, cuerpo) {
  const peticion = request(app)[metodo](ruta).set('Authorization', encabezado);
  return cuerpo ? peticion.send(cuerpo) : peticion;
}

/**
 * Crea un producto como administrador del supermercado.
 * @param {Record<string, unknown>} datos
 * @param {import('./ayudantes.js').NegocioDePrueba} [negocio]
 */
function crearProducto(datos, negocio = superAhorro) {
  return llamar('post', '/productos', negocio.encabezados.administrador, {
    categoriaId: granos,
    tipoImpuesto: 'exento',
    controlaStock: true,
    ...datos,
  });
}

/**
 * Un Excel en memoria con estas filas (la primera, los títulos).
 * @param {(string | number | null)[][]} filas
 */
function excel(filas) {
  return writeExcelFile(
    /** @type {any} */ (
      filas.map((fila) =>
        fila.map((valor) =>
          valor === null
            ? null
            : { type: typeof valor === 'number' ? Number : String, value: valor },
        ),
      )
    ),
  ).toBuffer();
}

/**
 * Sube un Excel a /productos/importar.
 * @param {Buffer} archivo
 * @param {'revisar' | 'aplicar'} modo
 * @param {string} [encabezado]
 */
function importar(archivo, modo, encabezado = superAhorro.encabezados.administrador) {
  return request(app)
    .post(`/productos/importar?modo=${modo}`)
    .set('Authorization', encabezado)
    .set('Content-Type', TIPO_EXCEL)
    .send(archivo);
}

beforeAll(async () => {
  superAhorro = await crearNegocioDePrueba('616000001', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });
  otroSuper = await crearNegocioDePrueba('616000002', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });

  const [categoriaGranos, categoriaFruver] = await Promise.all(
    ['Granos', 'Fruver'].map((nombre, orden) =>
      llamar('post', '/categorias', superAhorro.encabezados.administrador, { nombre, orden }),
    ),
  );
  granos = categoriaGranos.body.id;
  fruver = categoriaFruver.body.id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('códigos de barras, PLU y costo', () => {
  it('un producto lleva sus códigos, su PLU, su unidad, su marca, su costo y su mínimo', async () => {
    const res = await crearProducto({
      nombre: 'Fríjol rojo 500 g',
      precio: 6800,
      codigos: ['7700000000024', '7700000000031'],
      marca: 'Diana',
      costo: '5100',
      stockMinimo: '10',
    });
    const banano = await crearProducto({
      nombre: 'Banano',
      categoriaId: fruver,
      precio: 3200,
      plu: '0042',
      unidad: 'kilogramo',
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      codigos: ['7700000000024', '7700000000031'],
      marca: 'Diana',
      costo: '5100',
      stockMinimo: '10',
      unidad: 'unidad',
      plu: null,
    });
    // El PLU se guarda sin ceros a la izquierda.
    expect(banano.body).toMatchObject({ plu: '42', unidad: 'kilogramo', codigos: [] });
  });

  it('el cajero ve los productos sin su costo', async () => {
    const { body: lista } = await llamar('get', '/productos', superAhorro.encabezados.cajero);
    const frijol = lista.find((/** @type {{ nombre: string }} */ p) =>
      p.nombre.startsWith('Fríjol'),
    );
    const delDueno = await llamar('get', `/productos/${frijol.id}`, superAhorro.encabezados.dueno);

    expect(frijol).not.toHaveProperty('costo');
    expect(frijol.codigos).toHaveLength(2);
    expect(delDueno.body.costo).toBe('5100');
  });

  it('un código o un PLU no puede ser de dos productos del mismo negocio', async () => {
    const codigo = await crearProducto({
      nombre: 'Fríjol bola roja',
      precio: 7000,
      codigos: ['7700000000031'],
    });
    const plu = await crearProducto({ nombre: 'Banano bocadillo', precio: 4000, plu: '42' });
    // Otro supermercado sí puede usar los mismos.
    const enOtroNegocio = await llamar('post', '/categorias', otroSuper.encabezados.administrador, {
      nombre: 'Granos',
    }).then(({ body }) =>
      crearProducto(
        {
          categoriaId: body.id,
          nombre: 'Fríjol',
          precio: 6000,
          codigos: ['7700000000031'],
          plu: '42',
        },
        otroSuper,
      ),
    );

    expect(codigo.status).toBe(409);
    expect(codigo.body.error).toEqual({
      code: 'CODIGO_EN_USO',
      message: 'El código 7700000000031 ya es de "Fríjol rojo 500 g"',
    });
    expect(plu.status).toBe(409);
    expect(plu.body.error.code).toBe('PLU_EN_USO');
    expect(enOtroNegocio.status).toBe(201);
  });

  it('al editar, la lista de códigos reemplaza a la anterior', async () => {
    const { body: creado } = await crearProducto({
      nombre: 'Lenteja 500 g',
      precio: 4200,
      codigos: ['7700000000048', '7700000000055'],
    });
    const res = await llamar('patch', `/productos/${creado.id}`, superAhorro.encabezados.dueno, {
      codigos: ['7700000000055', '7700000000062'],
    });

    expect(res.status).toBe(200);
    expect(res.body.codigos).toEqual(['7700000000055', '7700000000062']);
    // El que quitó queda libre para otro producto.
    const otro = await crearProducto({
      nombre: 'Garbanzo',
      precio: 5000,
      codigos: ['7700000000048'],
    });
    expect(otro.status).toBe(201);
  });
});

describe('búsqueda', () => {
  beforeAll(async () => {
    await Promise.all([
      crearProducto({ nombre: 'Arroz blanco 500 g', precio: 2900, marca: 'Roa', stockMinimo: '5' }),
      crearProducto({
        nombre: 'Arroz blanco 1 kg',
        precio: 5600,
        marca: 'Roa',
        codigos: ['7700000000079'],
      }),
      crearProducto({ nombre: 'Arroz integral 1 kg', precio: 7200, activo: false }),
    ]);
  });

  /**
   * @param {string} consulta
   * @param {string} [encabezado]
   */
  const buscar = (consulta, encabezado = superAhorro.encabezados.cajero) =>
    llamar('get', `/productos/buscar?${consulta}`, encabezado);
  /** @param {{ productos: { nombre: string }[] }} cuerpo */
  const nombres = (cuerpo) => cuerpo.productos.map((producto) => producto.nombre);

  it('busca por palabras del nombre o la marca, sin importar tildes ni mayúsculas', async () => {
    const sinTilde = await buscar('texto=FRIJOL');
    const palabras = await buscar('texto=arroz 1 kg');
    const porMarca = await buscar('texto=roa');

    expect(nombres(sinTilde.body)).toEqual(['Fríjol rojo 500 g']);
    expect(nombres(palabras.body)).toEqual(['Arroz blanco 1 kg', 'Arroz integral 1 kg']);
    expect(nombres(porMarca.body)).toEqual(['Arroz blanco 1 kg', 'Arroz blanco 500 g']);
    // El cajero no ve el costo en la búsqueda.
    expect(sinTilde.body.productos[0]).not.toHaveProperty('costo');
  });

  it('busca por código de barras exacto y por PLU', async () => {
    const porCodigo = await buscar('texto=7700000000079');
    const porPlu = await buscar('texto=042');

    expect(nombres(porCodigo.body)).toEqual(['Arroz blanco 1 kg']);
    expect(nombres(porPlu.body)).toEqual(['Banano']);
  });

  it('pagina los resultados y filtra por activos, categoría y por agotarse', async () => {
    const pagina = await buscar('texto=arroz&porPagina=2&pagina=2');
    const activos = await buscar('texto=arroz&activo=true');
    const delFruver = await buscar(`categoriaId=${fruver}`);
    const porAgotarse = await buscar('porAgotarse=true');

    expect(pagina.body).toMatchObject({ total: 3, pagina: 2, porPagina: 2, paginas: 2 });
    expect(nombres(pagina.body)).toEqual(['Arroz integral 1 kg']);
    expect(activos.body.total).toBe(2);
    expect(nombres(delFruver.body)).toEqual(['Banano']);
    // Arroz de 500 g y Fríjol tienen mínimo y no tienen existencias.
    expect(nombres(porAgotarse.body)).toEqual(['Arroz blanco 500 g', 'Fríjol rojo 500 g']);
  });

  it('los comodines se buscan como letras y no se ven productos de otro negocio', async () => {
    const comodin = await buscar('texto=%25');
    const delOtro = await buscar('texto=frijol', otroSuper.encabezados.cajero);

    expect(comodin.body.total).toBe(0);
    expect(nombres(delOtro.body)).toEqual(['Fríjol']);
  });

  it('encuentra un producto por su código o su PLU, como al escanear', async () => {
    const porCodigo = await llamar(
      'get',
      '/productos/codigo/7700000000024',
      superAhorro.encabezados.cajero,
    );
    const porPlu = await llamar('get', '/productos/codigo/00042', superAhorro.encabezados.cajero);
    const ninguno = await llamar(
      'get',
      '/productos/codigo/999999999',
      superAhorro.encabezados.cajero,
    );

    expect(porCodigo.body.nombre).toBe('Fríjol rojo 500 g');
    expect(porCodigo.body).not.toHaveProperty('costo');
    expect(porPlu.body.nombre).toBe('Banano');
    expect(ninguno.status).toBe(404);
    expect(ninguno.body.error).toEqual({
      code: 'PRODUCTO_NO_ENCONTRADO',
      message: 'Ningún producto tiene el código 999999999',
    });
  });
});

describe('precios en bloque', () => {
  /** @param {Record<string, unknown>} cuerpo */
  const cambiar = (cuerpo, encabezado = superAhorro.encabezados.dueno) =>
    llamar('post', '/productos/precios-en-bloque', encabezado, cuerpo);

  /** @param {string} nombre */
  const precioDe = async (nombre) => {
    const producto = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.producto.findFirstOrThrow({ where: { nombre } }),
    );
    return producto.precio.toFixed(0);
  };

  it('primero muestra cómo quedarían, sin cambiar nada', async () => {
    const res = await cambiar({
      categoriaId: fruver,
      forma: 'porcentaje',
      cambio: 10,
      redondeo: 100,
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      aplicado: false,
      revisados: 1,
      cambiados: 1,
      cambios: [
        {
          id: expect.any(String),
          nombre: 'Banano',
          precioAnterior: '3200.00',
          precioNuevo: '3500.00',
        },
      ],
    });
    expect(await precioDe('Banano')).toBe('3200');
  });

  it('al aplicar cambia los precios, redondeados, y lo deja en la auditoría', async () => {
    const res = await cambiar({
      categoriaId: fruver,
      forma: 'porcentaje',
      cambio: 10,
      redondeo: 100,
      aplicar: true,
    });

    expect(res.body.aplicado).toBe(true);
    expect(await precioDe('Banano')).toBe('3500');
    const auditoria = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.auditoria.findFirstOrThrow({ where: { accion: 'cambiar_precios_en_bloque' } }),
    );
    expect(auditoria.detalle).toMatchObject({
      forma: 'porcentaje',
      cambio: '10',
      categoria: 'Fruver',
      productos: 1,
      cambios: [{ producto: 'Banano', precioAnterior: '3200.00', precioNuevo: '3500.00' }],
    });
  });

  it('por valor en pesos, a los productos elegidos', async () => {
    const { body: lista } = await llamar('get', '/productos', superAhorro.encabezados.dueno);
    const ids = lista
      .filter((/** @type {{ nombre: string }} */ p) => p.nombre.startsWith('Arroz blanco'))
      .map((/** @type {{ id: string }} */ p) => p.id);
    const res = await cambiar({
      productoIds: ids,
      forma: 'valor',
      cambio: '-250',
      redondeo: 50,
      aplicar: true,
    });

    expect(res.body.cambiados).toBe(2);
    expect(await precioDe('Arroz blanco 500 g')).toBe('2650');
    expect(await precioDe('Arroz blanco 1 kg')).toBe('5350');
  });

  it('no deja ningún precio en cero y el cajero no puede usarlo', async () => {
    const enCero = await cambiar({ forma: 'valor', cambio: -5000, aplicar: true });
    const cajero = await cambiar(
      { forma: 'porcentaje', cambio: 5 },
      superAhorro.encabezados.cajero,
    );

    expect(enCero.status).toBe(422);
    expect(enCero.body.error.code).toBe('PRECIO_INVALIDO');
    // No cambió ninguno, ni los que sí podían bajar.
    expect(await precioDe('Banano')).toBe('3500');
    expect(cajero.status).toBe(403);
  });
});

describe('Excel', () => {
  it('descarga el catálogo con las mismas columnas que se pueden subir', async () => {
    const res = await request(app)
      .get('/productos/exportar')
      .set('Authorization', superAhorro.encabezados.administrador)
      .buffer(true)
      .parse((respuesta, listo) => {
        /** @type {Buffer[]} */
        const partes = [];
        respuesta.on('data', (parte) => partes.push(parte));
        respuesta.on('end', () => listo(null, Buffer.concat(partes)));
      });
    const cajero = await llamar('get', '/productos/exportar', superAhorro.encabezados.cajero);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain(TIPO_EXCEL);
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="?productos-\d{4}-\d{2}-\d{2}\.xlsx"?$/,
    );
    const filas = await readSheet(res.body);
    expect(filas[0]).toEqual([
      'Códigos de barras',
      'PLU',
      'Nombre',
      'Categoría',
      'Marca',
      'Unidad',
      'Costo',
      'Precio',
      'Controla inventario',
      'Existencias',
      'Mínimo',
      'Activo',
    ]);
    expect(filas).toContainEqual([
      '7700000000024, 7700000000031',
      null,
      'Fríjol rojo 500 g',
      'Granos',
      'Diana',
      'Unidad',
      5100,
      6800,
      'Sí',
      0,
      10,
      'Sí',
    ]);
    // El costo va en el archivo: el cajero no lo puede descargar.
    expect(cajero.status).toBe(403);
  });

  /** Un Excel con un producto nuevo, uno que cambia de precio y una fila con errores. */
  const archivo = () =>
    excel([
      ['Código', 'Producto', 'Grupo', 'Precio de venta', 'Stock', 'Unidad', 'Columna rara'],
      ['7700000000086', 'Panela 500 g', 'Endulzantes', '$ 3.200', 12, 'und', 'x'],
      ['7700000000024', null, null, 7100, 50, null, null],
      [null, 'Producto sin precio', 'Granos', null, null, null, null],
      [null, null, null, null, null, null, null],
      ['7700000000093', 'Tomate chonto', 'Fruver', '4.500', '20,5', 'kg', null],
    ]);

  it('revisar dice qué pasaría con cada fila, sin guardar nada', async () => {
    const res = await importar(await archivo(), 'revisar');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      modo: 'revisar',
      filas: 4,
      nuevos: 2,
      actualizados: 1,
      sinCambios: 0,
      conErrores: 1,
      categoriasNuevas: ['Endulzantes'],
      existenciasIgnoradas: 1,
      columnasIgnoradas: ['Columna rara'],
      errores: [{ fila: 4, mensaje: 'Para crear el producto falta el precio' }],
      cambios: [
        { fila: 2, nombre: 'Panela 500 g', accion: 'nuevo', campos: [] },
        { fila: 3, nombre: 'Fríjol rojo 500 g', accion: 'actualizado', campos: ['precio'] },
        { fila: 6, nombre: 'Tomate chonto', accion: 'nuevo', campos: [] },
      ],
    });
    const panela = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.producto.findFirst({ where: { nombre: 'Panela 500 g' } }),
    );
    expect(panela).toBeNull();
  });

  it('aplicar guarda los productos, sus códigos, sus existencias y las categorías nuevas', async () => {
    const res = await importar(await archivo(), 'aplicar');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ modo: 'aplicar', nuevos: 2, actualizados: 1, conErrores: 1 });
    const productos = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.producto.findMany({
        where: { nombre: { in: ['Panela 500 g', 'Tomate chonto', 'Fríjol rojo 500 g'] } },
        include: { categoria: true, codigos: true, movimientos: true },
        orderBy: { nombre: 'asc' },
      }),
    );
    const [frijol, panela, tomate] = productos;
    expect(panela).toMatchObject({ unidad: 'unidad', controlaStock: true, tipoImpuesto: 'exento' });
    expect(panela.precio.toFixed(0)).toBe('3200');
    expect(panela.stock.toFixed(0)).toBe('12');
    expect(panela.categoria.nombre).toBe('Endulzantes');
    expect(panela.codigos.map((codigo) => codigo.codigo)).toEqual(['7700000000086']);
    // Las existencias iniciales quedan como una compra, para que el inventario cuadre.
    expect(panela.movimientos).toMatchObject([{ tipo: 'compra' }]);
    expect(tomate).toMatchObject({ unidad: 'kilogramo' });
    expect(tomate.stock.toFixed(1)).toBe('20.5');
    expect(tomate.categoria.nombre).toBe('Fruver');
    // Al que ya existía solo le cambia el precio: las existencias se cambian en Inventario.
    expect(frijol.precio.toFixed(0)).toBe('7100');
    expect(frijol.stock.toFixed(0)).toBe('0');

    const auditoria = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.auditoria.findFirstOrThrow({ where: { accion: 'importar_productos' } }),
    );
    expect(auditoria.detalle).toMatchObject({
      nuevos: 2,
      actualizados: 1,
      preciosCambiados: [
        { producto: 'Fríjol rojo 500 g', precioAnterior: '6800.00', precioNuevo: '7100.00' },
      ],
    });
  });

  it('subir el mismo archivo otra vez no duplica nada', async () => {
    const res = await importar(await archivo(), 'revisar');

    expect(res.body).toMatchObject({ nuevos: 0, actualizados: 0, sinCambios: 3, conErrores: 1 });
  });

  it('rechaza lo que no es un Excel, un archivo sin títulos conocidos y al cajero', async () => {
    const texto = await importar(Buffer.from('codigo,nombre\n1,arroz'), 'revisar');
    const sinTitulos = await importar(
      await excel([
        ['Hola', 'Mundo'],
        ['a', 'b'],
      ]),
      'revisar',
    );
    const json = await llamar(
      'post',
      '/productos/importar',
      superAhorro.encabezados.administrador,
      {
        productos: [],
      },
    );
    const cajero = await importar(await archivo(), 'aplicar', superAhorro.encabezados.cajero);

    expect(texto.status).toBe(422);
    expect(texto.body.error.code).toBe('ARCHIVO_INVALIDO');
    expect(sinTitulos.status).toBe(422);
    expect(sinTitulos.body.error.code).toBe('COLUMNAS_FALTANTES');
    expect(json.status).toBe(400);
    expect(cajero.status).toBe(403);
  });
});
