// @ts-check
// El Excel de productos: las columnas, cómo se lee un archivo que sube el negocio (aceptando
// los nombres de columna más comunes) y cómo se escribe el catálogo para descargarlo. El
// archivo que se descarga se puede editar y volver a subir tal cual.
import { readSheet } from 'read-excel-file/node';
import writeExcelFile from 'write-excel-file/node';
import { AppError } from '../../lib/errors.js';
import { sinTildes } from '../../lib/texto.js';

/** @typedef {import('./menu.schemas.js').UnidadVenta} UnidadVenta */

/** Tipo de contenido de un archivo de Excel (.xlsx). */
export const TIPO_EXCEL = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Cuántas filas de productos puede tener un archivo. */
export const MAXIMO_FILAS = 10000;

/**
 * @typedef {'codigos' | 'plu' | 'nombre' | 'categoria' | 'marca' | 'unidad' | 'costo'
 *   | 'precio' | 'controlaStock' | 'stock' | 'stockMinimo' | 'activo'} ClaveColumna
 */

/**
 * Las columnas del Excel, en el orden en que se descargan. `otrosNombres` son los títulos que
 * también se aceptan al subir un archivo (sin tildes ni mayúsculas).
 * @type {ReadonlyArray<{ clave: ClaveColumna, titulo: string, ancho: number,
 *   otrosNombres: string[] }>}
 */
export const COLUMNAS = Object.freeze([
  {
    clave: 'codigos',
    titulo: 'Códigos de barras',
    ancho: 24,
    otrosNombres: ['codigo de barras', 'codigo', 'codigos', 'ean', 'codigo barras', 'barras'],
  },
  { clave: 'plu', titulo: 'PLU', ancho: 8, otrosNombres: ['codigo balanza', 'codigo de balanza'] },
  {
    clave: 'nombre',
    titulo: 'Nombre',
    ancho: 40,
    otrosNombres: ['producto', 'descripcion', 'nombre del producto', 'articulo'],
  },
  {
    clave: 'categoria',
    titulo: 'Categoría',
    ancho: 22,
    otrosNombres: ['grupo', 'departamento', 'linea', 'seccion'],
  },
  { clave: 'marca', titulo: 'Marca', ancho: 16, otrosNombres: ['fabricante'] },
  { clave: 'unidad', titulo: 'Unidad', ancho: 11, otrosNombres: ['unidad de venta', 'medida'] },
  {
    clave: 'costo',
    titulo: 'Costo',
    ancho: 12,
    otrosNombres: ['precio de costo', 'costo unitario'],
  },
  {
    clave: 'precio',
    titulo: 'Precio',
    ancho: 12,
    otrosNombres: ['precio de venta', 'precio venta', 'pvp', 'valor'],
  },
  {
    clave: 'controlaStock',
    titulo: 'Controla inventario',
    ancho: 12,
    otrosNombres: ['inventario', 'maneja inventario', 'controla stock'],
  },
  {
    clave: 'stock',
    titulo: 'Existencias',
    ancho: 12,
    otrosNombres: ['stock', 'cantidad', 'existencia', 'inventario inicial'],
  },
  {
    clave: 'stockMinimo',
    titulo: 'Mínimo',
    ancho: 10,
    otrosNombres: ['stock minimo', 'existencias minimas', 'minimo de existencias'],
  },
  { clave: 'activo', titulo: 'Activo', ancho: 8, otrosNombres: ['estado', 'disponible'] },
]);

/** Cómo se escribe cada unidad en el Excel. */
export const NOMBRES_UNIDAD = Object.freeze(
  /** @type {Record<UnidadVenta, string>} */ ({
    unidad: 'Unidad',
    kilogramo: 'Kilogramo',
    gramo: 'Gramo',
    libra: 'Libra',
    litro: 'Litro',
  }),
);

/**
 * Título de columna comparable: sin tildes, en minúsculas y con un solo espacio.
 * @param {string} titulo
 */
function tituloComparable(titulo) {
  return sinTildes(titulo)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Clave de columna de cada título aceptado. */
const COLUMNA_POR_TITULO = new Map(
  COLUMNAS.flatMap((columna) =>
    [columna.titulo, ...columna.otrosNombres].map((titulo) => [
      tituloComparable(titulo),
      columna.clave,
    ]),
  ),
);

/**
 * Texto de una celda tal como llega del Excel. Las celdas vacías quedan en null.
 * @param {unknown} valor
 * @returns {string | null}
 */
function textoDeCelda(valor) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'boolean') return valor ? 'sí' : 'no';
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  const texto = String(valor).trim();
  return texto === '' ? null : texto;
}

/**
 * @typedef {object} FilaDelExcel
 * @property {number} numero Número de la fila en Excel (la de los títulos es la 1).
 * @property {Partial<Record<ClaveColumna, string | null>>} valores Texto de cada columna
 *   reconocida.
 */

/**
 * Lee un Excel de productos: la primera hoja, con los títulos en la primera fila con datos.
 * @param {Buffer} archivo
 * @returns {Promise<{ filas: FilaDelExcel[], columnas: ClaveColumna[], ignoradas: string[] }>}
 *   columnas: las reconocidas; ignoradas: los títulos que no se reconocieron.
 * @throws {AppError} 422 ARCHIVO_INVALIDO, COLUMNAS_FALTANTES o DEMASIADAS_FILAS.
 */
export async function leerExcelDeProductos(archivo) {
  // 1. Leer la primera hoja.
  /** @type {unknown[][]} */
  let celdas;
  try {
    celdas = /** @type {unknown[][]} */ (await readSheet(archivo));
  } catch {
    throw new AppError(
      422,
      'ARCHIVO_INVALIDO',
      'El archivo no es un Excel (.xlsx). Ábrelo en Excel y guárdalo como "Libro de Excel"',
    );
  }

  // 2. Los títulos: la primera fila que tenga algo escrito.
  const indiceTitulos = celdas.findIndex((fila) => fila.some((celda) => textoDeCelda(celda)));
  if (indiceTitulos === -1) {
    throw new AppError(422, 'ARCHIVO_INVALIDO', 'El archivo no tiene productos');
  }
  /** @type {(ClaveColumna | undefined)[]} */
  const claves = [];
  /** @type {string[]} */
  const ignoradas = [];
  for (const celda of celdas[indiceTitulos]) {
    const titulo = textoDeCelda(celda);
    const clave = titulo ? COLUMNA_POR_TITULO.get(tituloComparable(titulo)) : undefined;
    // Una columna repetida solo cuenta la primera vez.
    const repetida = clave !== undefined && claves.includes(clave);
    claves.push(repetida ? undefined : clave);
    if (titulo && (!clave || repetida)) ignoradas.push(titulo);
  }
  const columnas = /** @type {ClaveColumna[]} */ (claves.filter(Boolean));

  // 3. Para reconocer cada producto hace falta su nombre, su código de barras o su PLU.
  if (
    !['nombre', 'codigos', 'plu'].some((clave) => columnas.includes(/** @type {any} */ (clave)))
  ) {
    throw new AppError(
      422,
      'COLUMNAS_FALTANTES',
      'Falta la columna "Nombre" (o "Códigos de barras"). Revisa que la primera fila tenga los títulos',
    );
  }

  // 4. Las filas de productos, sin las vacías.
  /** @type {FilaDelExcel[]} */
  const filas = [];
  celdas.slice(indiceTitulos + 1).forEach((fila, posicion) => {
    /** @type {FilaDelExcel['valores']} */
    const valores = {};
    claves.forEach((clave, indice) => {
      if (clave) valores[clave] = textoDeCelda(fila[indice]);
    });
    if (Object.values(valores).some((valor) => valor !== null)) {
      filas.push({ numero: indiceTitulos + posicion + 2, valores });
    }
  });
  if (filas.length > MAXIMO_FILAS) {
    throw new AppError(
      422,
      'DEMASIADAS_FILAS',
      `El archivo tiene ${filas.length} productos y el máximo es ${MAXIMO_FILAS}. Divídelo en varios archivos`,
    );
  }
  return { filas, columnas, ignoradas };
}

/**
 * @typedef {object} ProductoParaExcel
 * @property {string[]} codigos
 * @property {string | null} plu
 * @property {string} nombre
 * @property {string} categoria
 * @property {string | null} marca
 * @property {UnidadVenta} unidad
 * @property {{ toNumber(): number } | null} costo
 * @property {{ toNumber(): number }} precio
 * @property {boolean} controlaStock
 * @property {{ toNumber(): number }} stock
 * @property {{ toNumber(): number } | null} stockMinimo
 * @property {boolean} activo
 */

/**
 * Escribe el catálogo en un Excel con las mismas columnas que se pueden subir.
 * Los códigos y el PLU van como texto para no perder los ceros a la izquierda.
 * @param {ProductoParaExcel[]} productos
 * @returns {Promise<Buffer>}
 */
export async function escribirExcelDeProductos(productos) {
  const titulos = COLUMNAS.map((columna) => ({ value: columna.titulo, fontWeight: 'bold' }));
  /** @param {string | null} valor */
  const texto = (valor) => (valor === null ? null : { type: String, value: valor });
  /** @param {{ toNumber(): number } | null} valor */
  const numero = (valor) => (valor === null ? null : { type: Number, value: valor.toNumber() });
  /** @param {boolean} valor */
  const siNo = (valor) => ({ type: String, value: valor ? 'Sí' : 'No' });

  const filas = productos.map((producto) => [
    texto(producto.codigos.join(', ') || null),
    texto(producto.plu),
    texto(producto.nombre),
    texto(producto.categoria),
    texto(producto.marca),
    texto(NOMBRES_UNIDAD[producto.unidad]),
    numero(producto.costo),
    numero(producto.precio),
    siNo(producto.controlaStock),
    numero(producto.stock),
    numero(producto.stockMinimo),
    siNo(producto.activo),
  ]);

  return writeExcelFile(/** @type {any} */ ([titulos, ...filas]), {
    columns: COLUMNAS.map((columna) => ({ width: columna.ancho })),
    sheet: 'Productos',
    stickyRowsCount: 1,
  }).toBuffer();
}
