// @ts-check
// Productos de supermercado (SuperZenda): cómo se vende cada uno (por unidad o a granel), sus
// códigos de barras, la ganancia sobre el costo y si está por agotarse. Son funciones puras,
// sin Vue ni el API, para probarlas fácil (tests/unit/productos.test.js).
//
// Las reglas son las del backend (src/modules/menu/menu.schemas.js); el que decide es el API.
import { aDecimal, formatearCantidad } from './dinero.js';

/**
 * Cómo se vende un producto, como lo entrega el API.
 * @typedef {'unidad' | 'kilogramo' | 'gramo' | 'libra' | 'litro'} UnidadVenta
 */

/**
 * Las unidades de venta: su nombre, su abreviatura, a qué cantidad corresponde el precio
 * ("un kilo") y si se vende a granel (con decimales).
 * @type {Readonly<Record<UnidadVenta, { etiqueta: string, corta: string, medida: string,
 *   aGranel: boolean }>>}
 */
export const UNIDADES_VENTA = Object.freeze({
  unidad: { etiqueta: 'Por unidad', corta: 'und', medida: 'una unidad', aGranel: false },
  kilogramo: { etiqueta: 'Por kilo', corta: 'kg', medida: 'un kilo', aGranel: true },
  libra: { etiqueta: 'Por libra', corta: 'lb', medida: 'una libra', aGranel: true },
  gramo: { etiqueta: 'Por gramo', corta: 'g', medida: 'un gramo', aGranel: true },
  litro: { etiqueta: 'Por litro', corta: 'L', medida: 'un litro', aGranel: true },
});

/** Productos por página en el catálogo (GET /productos/buscar). */
export const PRODUCTOS_POR_PAGINA = 50;

/**
 * Qué productos se ven en el catálogo según su estado.
 * @typedef {'todos' | 'activos' | 'inactivos' | 'por_agotarse'} EstadoDelFiltro
 */

/** Las opciones del filtro de estado del catálogo, en orden. */
export const ESTADOS_DEL_FILTRO = Object.freeze([
  { value: 'todos', label: 'Todos' },
  { value: 'activos', label: 'Disponibles' },
  { value: 'inactivos', label: 'No disponibles' },
  { value: 'por_agotarse', label: 'Por agotarse' },
]);

/** Cuántos códigos de barras puede tener un producto (como en el backend). */
export const MAXIMO_CODIGOS = 10;

/** Cuántas teclas rápidas muestra la caja como máximo (como en el backend). */
export const MAXIMO_TECLAS_RAPIDAS = 40;

/**
 * Datos de una unidad de venta. Una que no conoce se toma como "por unidad".
 * @param {string | null | undefined} unidad
 */
export function datosDeUnidad(unidad) {
  return UNIDADES_VENTA[/** @type {UnidadVenta} */ (unidad)] ?? UNIDADES_VENTA.unidad;
}

/**
 * Existencias con su unidad: "12 und", "35,5 kg".
 * @param {string | number} stock
 * @param {string | null | undefined} unidad
 */
export function formatearExistencias(stock, unidad) {
  return `${formatearCantidad(stock)}\u00a0${datosDeUnidad(unidad).corta}`;
}

/**
 * Precio con su unidad de medida: "$ 3.200 / kg" en lo que se vende a granel.
 * @param {string} precioFormateado El precio ya en pesos ("$ 3.200").
 * @param {string | null | undefined} unidad
 */
export function precioConUnidad(precioFormateado, unidad) {
  const datos = datosDeUnidad(unidad);
  return datos.aGranel ? `${precioFormateado} / ${datos.corta}` : precioFormateado;
}

/**
 * Indica si un texto es un código de barras válido: de 3 a 32 dígitos, letras o guiones.
 * @param {string} codigo
 */
export function esCodigoValido(codigo) {
  return /^[0-9A-Za-z-]{3,32}$/.test(codigo);
}

/**
 * Los códigos de barras escritos o escaneados en un texto (separados por espacios, comas o
 * punto y coma), sin repetir.
 * @param {string} texto
 * @returns {string[]}
 */
export function codigosDelTexto(texto) {
  return [...new Set(texto.split(/[\s,;]+/).filter(Boolean))];
}

/**
 * Indica si un PLU es válido: de 1 a 6 dígitos.
 * @param {string} plu
 */
export function esPluValido(plu) {
  return /^\d{1,6}$/.test(plu);
}

/**
 * Lo que se gana en cada unidad vendida y qué porcentaje es del precio de venta. Es ayuda
 * visual: si el negocio cobra impuestos, el precio los incluye.
 * @param {string | null | undefined} precio
 * @param {string | null | undefined} costo
 * @returns {{ ganancia: import('./dinero.js').ValorDecimal, porcentaje:
 *   import('./dinero.js').ValorDecimal } | null} null si falta el costo o el precio.
 */
export function gananciaDelProducto(precio, costo) {
  if (!precio || !costo) return null;
  const venta = aDecimal(precio);
  if (venta.lessThanOrEqualTo(0)) return null;
  const ganancia = venta.minus(aDecimal(costo));
  return { ganancia, porcentaje: ganancia.div(venta).mul(100).toDecimalPlaces(1) };
}

/**
 * Indica si un producto está en su mínimo de existencias o por debajo.
 * @param {{ controlaStock: boolean, stock: string, stockMinimo?: string | null }} producto
 */
export function estaPorAgotarse(producto) {
  if (
    !producto.controlaStock ||
    producto.stockMinimo === null ||
    producto.stockMinimo === undefined
  ) {
    return false;
  }
  return aDecimal(producto.stock).lessThanOrEqualTo(aDecimal(producto.stockMinimo));
}

/**
 * A cuántos pesos se puede redondear un precio nuevo en un cambio en bloque (como en el
 * backend).
 */
export const REDONDEOS = Object.freeze([
  { value: 1, label: 'Al peso' },
  { value: 50, label: 'A $ 50' },
  { value: 100, label: 'A $ 100' },
  { value: 500, label: 'A $ 500' },
  { value: 1000, label: 'A $ 1.000' },
]);

/**
 * Nombres de los campos que cambia una importación, como los entrega el API en `campos`.
 * @type {Readonly<Record<string, string>>}
 */
export const CAMPOS_IMPORTADOS = Object.freeze({
  nombre: 'nombre',
  categoria: 'categoría',
  plu: 'PLU',
  marca: 'marca',
  unidad: 'unidad',
  costo: 'costo',
  precio: 'precio',
  controlaStock: 'inventario',
  stockMinimo: 'mínimo',
  activo: 'disponible',
  codigos: 'códigos',
});

/**
 * Qué cambia en un producto importado, en una línea: "precio, costo y códigos".
 * @param {string[]} campos
 */
export function describirCamposImportados(campos) {
  const nombres = campos.map((campo) => CAMPOS_IMPORTADOS[campo] ?? campo);
  if (nombres.length <= 1) return nombres.join('');
  return `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
}

/**
 * Dígito de control de un EAN-13 a partir de sus primeros 12 dígitos: los de posición par
 * (contando desde 1) pesan 3 y los impares 1. Es el mismo cálculo del backend.
 * @param {string} doceDigitos
 */
export function digitoDeControlEan13(doceDigitos) {
  const suma = [...doceDigitos].reduce(
    (total, digito, indice) => total + Number(digito) * (indice % 2 === 0 ? 1 : 3),
    0,
  );
  return (10 - (suma % 10)) % 10;
}

/**
 * Una etiqueta de la balanza de ejemplo, por partes, para explicar cómo se lee: 1,250 kg del
 * PLU 12 con el formato del negocio.
 * @param {number} digitosPlu De 4 a 6.
 * @returns {{ prefijo: string, plu: string, gramos: string, control: string }}
 */
export function ejemploDeEtiqueta(digitosPlu) {
  const prefijo = '2'.padEnd(7 - digitosPlu, '0');
  const plu = '12'.padStart(digitosPlu, '0');
  const gramos = '01250';
  return {
    prefijo,
    plu,
    gramos,
    control: String(digitoDeControlEan13(`${prefijo}${plu}${gramos}`)),
  };
}
