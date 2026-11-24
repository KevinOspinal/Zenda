// @ts-check
// Esquemas Zod de categorías y productos.
import { z } from 'zod';
import {
  alMenosUnCampo,
  esquemaBooleanoEnUrl,
  esquemaId,
  esquemaMonto,
  textoObligatorio,
} from '../../lib/esquemas.js';

// ───────────────────────────── Categorías ─────────────────────────────

const camposCategoria = {
  nombre: textoObligatorio(60),
  // Posición en el menú: 0 se muestra primero.
  orden: z.number().int().min(0).max(1000),
};

/** POST /categorias */
export const esquemaCrearCategoria = z.object({
  ...camposCategoria,
  orden: camposCategoria.orden.default(0),
});

/** PATCH /categorias/:id */
export const esquemaActualizarCategoria = alMenosUnCampo(z.object(camposCategoria).partial());

// ───────────────────────────── Productos ─────────────────────────────

/**
 * Cómo se vende un producto (ver UnidadVenta en prisma/schema.prisma): por unidad o a granel
 * (kilogramo, gramo, libra o litro), con cantidades que pueden llevar decimales.
 */
export const UNIDADES_VENTA = /** @type {const} */ ([
  'unidad',
  'kilogramo',
  'gramo',
  'libra',
  'litro',
]);

/** @typedef {typeof UNIDADES_VENTA[number]} UnidadVenta */

/** Cuántos códigos de barras puede tener un producto. */
export const MAXIMO_CODIGOS = 10;

/**
 * Código de barras: EAN-13, EAN-8, UPC o un código interno del negocio. Las pistolas lectoras
 * envían dígitos; los códigos internos también pueden llevar letras y guiones.
 */
export const esquemaCodigoBarras = z
  .string()
  .trim()
  .regex(/^[0-9A-Za-z-]{3,32}$/, 'el código de barras debe tener de 3 a 32 dígitos o letras');

/**
 * Lista de códigos de barras de un producto, sin repetidos.
 */
export const esquemaListaCodigos = z
  .array(esquemaCodigoBarras)
  .max(MAXIMO_CODIGOS, `máximo ${MAXIMO_CODIGOS} códigos de barras por producto`)
  .refine((codigos) => new Set(codigos).size === codigos.length, 'hay códigos repetidos');

/**
 * Quita los ceros a la izquierda de un PLU: la balanza imprime "00042" y el producto tiene "42".
 * @param {string} plu Solo dígitos.
 */
export function normalizarPlu(plu) {
  return plu.replace(/^0+(?=\d)/, '');
}

/** PLU de la balanza: de 1 a 6 dígitos. Se guarda sin ceros a la izquierda ("0042" → "42"). */
export const esquemaPlu = z
  .union([z.string().trim(), z.number().int().nonnegative()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,6}$/, 'el PLU debe tener de 1 a 6 dígitos'))
  .transform(normalizarPlu);

/** Cantidad sin signo con hasta 3 decimales (existencias mínimas), entregada como texto. */
export const esquemaCantidad = z
  .union([z.string().trim(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,9}(\.\d{1,3})?$/, 'debe ser un número con máximo 3 decimales'));

const camposProducto = {
  categoriaId: esquemaId,
  nombre: textoObligatorio(80),
  descripcion: z.string().trim().max(300).nullable(),
  // Precio final del menú, con el impuesto incluido.
  precio: esquemaMonto,
  tipoImpuesto: z.enum(['impoconsumo', 'iva', 'exento']),
  controlaStock: z.boolean(),
  activo: z.boolean(),
  // Grupos de opciones que se eligen al pedirlo (término, adiciones...), en el orden en que se
  // muestran. Se envía la lista completa: reemplaza la anterior.
  gruposOpciones: z
    .array(esquemaId)
    .max(10, 'máximo 10 grupos de opciones por producto')
    .refine((ids) => new Set(ids).size === ids.length, 'hay grupos repetidos'),
  // ── Datos de supermercado (SuperZenda); en un restaurante se dejan vacíos. ──
  // Códigos de barras con los que se escanea. Se envía la lista completa: reemplaza la anterior.
  codigos: esquemaListaCodigos,
  // Código corto de la balanza para los productos que se pesan.
  plu: esquemaPlu.nullable(),
  unidad: z.enum(UNIDADES_VENTA, 'unidad inválida'),
  marca: z.string().trim().max(60, 'máximo 60 caracteres').nullable(),
  // Lo que le cuesta al negocio, para el margen. Solo lo ven quienes editan el menú.
  costo: esquemaMonto.nullable(),
  stockMinimo: esquemaCantidad.nullable(),
  // Sale en las teclas rápidas de la caja: lo que no tiene código de barras (pan, bolsa).
  teclaRapida: z.boolean(),
};

/** POST /productos */
export const esquemaCrearProducto = z.object({
  ...camposProducto,
  descripcion: camposProducto.descripcion.optional(),
  controlaStock: camposProducto.controlaStock.default(false),
  activo: camposProducto.activo.default(true),
  gruposOpciones: camposProducto.gruposOpciones.default([]),
  codigos: camposProducto.codigos.default([]),
  plu: camposProducto.plu.optional(),
  unidad: camposProducto.unidad.default('unidad'),
  marca: camposProducto.marca.optional(),
  costo: camposProducto.costo.optional(),
  stockMinimo: camposProducto.stockMinimo.optional(),
  teclaRapida: camposProducto.teclaRapida.default(false),
});

/**
 * PATCH /productos/:id
 * El stock no se edita aquí: cambia solo con movimientos de inventario (ventas, compras, ajustes).
 */
export const esquemaActualizarProducto = alMenosUnCampo(z.object(camposProducto).partial());

/** GET /productos?categoriaId=...&activo=true */
export const esquemaFiltrosProductos = z.object({
  categoriaId: esquemaId.optional(),
  activo: esquemaBooleanoEnUrl.optional(),
});

/** Cuántas teclas rápidas muestra la caja como máximo. */
export const MAXIMO_TECLAS_RAPIDAS = 40;

/** Productos por página en la búsqueda. */
export const POR_PAGINA = 50;

/** GET /productos/buscar?texto=arroz&pagina=2 */
export const esquemaBusquedaProductos = z.object({
  // Palabras del nombre o la marca (sin importar tildes ni mayúsculas), un código de barras o
  // un PLU. Vacío: todos.
  texto: z.string().trim().max(80, 'máximo 80 caracteres').default(''),
  categoriaId: esquemaId.optional(),
  activo: esquemaBooleanoEnUrl.optional(),
  // true: solo los que controlan inventario y están en su mínimo o por debajo.
  porAgotarse: esquemaBooleanoEnUrl.optional(),
  pagina: z.coerce.number().int().min(1).max(100000).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(POR_PAGINA),
});

/** GET /productos/codigo/:codigo: un código de barras o un PLU (el de 1 a 6 dígitos). */
export const esquemaParamsCodigo = z.object({
  codigo: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z-]{1,32}$/, 'el código debe tener de 1 a 32 dígitos o letras'),
});

// ───────────────────────────── Precios en bloque ─────────────────────────────

/** A cuántos pesos se puede redondear el precio nuevo: 1 (pesos enteros), 50, 100, 500 o 1.000. */
export const REDONDEOS = /** @type {const} */ ([1, 50, 100, 500, 1000]);

/** Cuántos productos se pueden elegir uno a uno en un cambio de precios. */
export const MAXIMO_PRODUCTOS_EN_BLOQUE = 5000;

/**
 * POST /productos/precios-en-bloque. Sube o baja el precio de muchos productos a la vez: los
 * de una categoría, los elegidos o todos. Con `aplicar: false` solo muestra cómo quedarían.
 */
export const esquemaPreciosEnBloque = z
  .object({
    categoriaId: esquemaId.optional(),
    productoIds: z
      .array(esquemaId)
      .min(1, 'elija al menos un producto')
      .max(MAXIMO_PRODUCTOS_EN_BLOQUE, `máximo ${MAXIMO_PRODUCTOS_EN_BLOQUE} productos`)
      .optional(),
    // porcentaje: 10 sube 10 %, -5 baja 5 %. valor: pesos que se suman (o restan, si es negativo).
    forma: z.enum(['porcentaje', 'valor'], 'la forma debe ser porcentaje o valor'),
    cambio: z
      .union([z.string().trim(), z.number()])
      .transform(String)
      .pipe(
        z.string().regex(/^-?\d{1,9}(\.\d{1,2})?$/, 'debe ser un número con máximo 2 decimales'),
      ),
    redondeo: z.literal(REDONDEOS, 'el redondeo debe ser 1, 50, 100, 500 o 1000').default(1),
    aplicar: z.boolean().default(false),
  })
  .refine((datos) => !(datos.categoriaId && datos.productoIds), {
    message: 'elija una categoría o unos productos, no los dos',
    path: ['productoIds'],
  })
  .refine((datos) => Number(datos.cambio) !== 0, {
    message: 'el cambio no puede ser cero',
    path: ['cambio'],
  })
  .refine(
    (datos) =>
      datos.forma === 'valor' || (Number(datos.cambio) >= -90 && Number(datos.cambio) <= 500),
    { message: 'el porcentaje debe estar entre -90 y 500', path: ['cambio'] },
  );

// ───────────────────────────── Excel ─────────────────────────────

/** POST /productos/importar?modo=revisar */
export const esquemaModoImportacion = z.object({
  // revisar: solo dice qué pasaría; aplicar: guarda los cambios.
  modo: z.enum(['revisar', 'aplicar'], 'el modo debe ser revisar o aplicar').default('revisar'),
});

/** El archivo llega tal cual en el cuerpo de la petición. */
export const esquemaArchivoExcel = z
  .instanceof(Buffer, { message: 'envíe el archivo de Excel (.xlsx) en el cuerpo' })
  .refine((archivo) => archivo.length > 0, 'el archivo está vacío');
