// @ts-check
// Las etiquetas de góndola de SuperZenda, sin Vue ni el API:
// - Qué dice cada una: nombre, marca, precio (por kilo en lo que se pesa), la promoción de hoy
//   si tiene y el código para escanear (el de barras o, si no tiene, el PLU).
// - El precio por unidad de medida ("$ 5,60 el gramo") cuando el nombre dice el contenido
//   ("Arroz blanco 1 kg", "Gaseosa 1,5 L", "Leche six pack 6 x 1 L"), para comparar tamaños.
// - Cuántas caben en una hoja carta.
// Se prueban en tests/unit/etiquetas.test.js.
import { Decimal, aDecimal, formatearPesos } from './dinero.js';
import { datosDeUnidad } from './productos.js';
import { describirPromocion } from './promociones.js';

/** Etiquetas por hoja carta: 3 columnas × 7 filas de 66 × 38 mm. */
export const ETIQUETAS_POR_HOJA = 21;
/** Copias de una misma etiqueta como máximo. */
export const MAXIMO_COPIAS = 50;

/** Cuántos gramos o mililitros trae cada unidad de medida que se escribe en un nombre. */
const MEDIDAS = Object.freeze(
  /** @type {Record<string, { base: 'gramo' | 'mililitro', factor: number }>} */ ({
    kg: { base: 'gramo', factor: 1000 },
    kilo: { base: 'gramo', factor: 1000 },
    kilos: { base: 'gramo', factor: 1000 },
    g: { base: 'gramo', factor: 1 },
    gr: { base: 'gramo', factor: 1 },
    grs: { base: 'gramo', factor: 1 },
    l: { base: 'mililitro', factor: 1000 },
    lt: { base: 'mililitro', factor: 1000 },
    litro: { base: 'mililitro', factor: 1000 },
    litros: { base: 'mililitro', factor: 1000 },
    ml: { base: 'mililitro', factor: 1 },
    cc: { base: 'mililitro', factor: 1 },
  }),
);

/**
 * El contenido de un producto según su nombre, en gramos o mililitros: "Arroz 1 kg" son
 * 1000 g; "Leche six pack 6 x 1 L" son 6000 ml. Null si el nombre no lo dice.
 * @param {string} nombre
 * @returns {{ cantidad: Decimal, base: 'gramo' | 'mililitro' } | null}
 */
export function contenidoDelNombre(nombre) {
  const texto = nombre.toLowerCase();
  const patron =
    /(?:(\d{1,3})\s*x\s*)?(\d+(?:[.,]\d+)?)\s*(kg|kilos?|grs?|g|litros?|lt|l|ml|cc)\b/g;
  /** @type {RegExpExecArray | null} */
  let ultimo = null;
  for (const coincidencia of texto.matchAll(patron)) ultimo = coincidencia;
  if (!ultimo) return null;
  const medida = MEDIDAS[/** @type {string} */ (ultimo[3])];
  if (!medida) return null;
  const veces = ultimo[1] ? Number(ultimo[1]) : 1;
  const cantidad = aDecimal(/** @type {string} */ (ultimo[2]).replace(',', '.'))
    .times(medida.factor)
    .times(veces);
  return cantidad.greaterThan(0) ? { cantidad, base: medida.base } : null;
}

/**
 * El precio por gramo o por mililitro: "$ 5,60 el gramo". Null si no se sabe el contenido o el
 * producto se vende por peso (su precio ya es por kilo).
 * @param {{ nombre: string, precio: string, unidad?: string | null }} producto
 * @param {import('./dinero.js').ValorDinero} [precio] El que se cobra (con la promoción).
 */
export function precioPorMedida(producto, precio = producto.precio) {
  if (datosDeUnidad(producto.unidad).aGranel) return null;
  const contenido = contenidoDelNombre(producto.nombre);
  if (!contenido) return null;
  const porUnidad = aDecimal(precio).dividedBy(contenido.cantidad);
  const texto = new Intl.NumberFormat('es-CO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(porUnidad.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber());
  return `$\u00a0${texto} el ${contenido.base}`;
}

/**
 * Lo que dice una etiqueta.
 * @typedef {object} DatosDeEtiqueta
 * @property {string} id El del producto.
 * @property {string} nombre
 * @property {string | null} marca
 * @property {string} precio El precio que se cobra, ya en pesos ("$ 9.800").
 * @property {string} porUnidad "/ kg" en lo que se pesa; vacío en lo demás.
 * @property {string | null} antes El precio sin la promoción, si la promoción lo baja.
 * @property {string | null} ahorro Lo que se ahorra con ese descuento ("$ 1.785").
 * @property {{ nombre: string, texto: string } | null} promocion
 * @property {string | null} precioPorMedida
 * @property {string | null} codigo Para escanear: el código de barras o el PLU.
 * @property {boolean} esPlu Si el código es el PLU de la balanza (no tiene código de barras).
 */

/**
 * Arma los datos de la etiqueta de un producto con su promoción de hoy (si tiene).
 * - Descuento: el precio con el descuento, redondeado a pesos como en la caja, y el de antes.
 * - Lleve y pague, precio por cantidad: el precio normal y la promoción escrita.
 * @param {{ id: string, nombre: string, marca?: string | null, precio: string,
 *   unidad?: string | null, codigos?: string[], plu?: string | null }} producto
 * @param {import('./promociones.js').PromocionDeHoy | null} [promocion]
 * @returns {DatosDeEtiqueta}
 */
export function datosDeLaEtiqueta(producto, promocion = null) {
  const unidad = producto.unidad ?? 'unidad';
  const datosUnidad = datosDeUnidad(unidad);
  let cobrado = aDecimal(producto.precio);
  /** @type {string | null} */
  let antes = null;
  /** @type {string | null} */
  let ahorro = null;
  if (promocion?.tipo === 'descuento' && promocion.porcentaje) {
    const descuento = cobrado
      .times(promocion.porcentaje)
      .dividedBy(100)
      .toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    if (descuento.greaterThan(0)) {
      antes = formatearPesos(cobrado);
      ahorro = formatearPesos(descuento);
      cobrado = cobrado.minus(descuento);
    }
  }
  return {
    id: producto.id,
    nombre: producto.nombre,
    marca: producto.marca ?? null,
    precio: formatearPesos(cobrado),
    porUnidad: datosUnidad.aGranel ? `/ ${datosUnidad.corta}` : '',
    antes,
    ahorro,
    promocion: promocion
      ? { nombre: promocion.nombre, texto: describirPromocion(promocion, unidad) }
      : null,
    precioPorMedida: precioPorMedida({ ...producto, unidad }, cobrado),
    codigo: producto.codigos?.[0] ?? producto.plu ?? null,
    esPlu: !producto.codigos?.length && Boolean(producto.plu),
  };
}

/**
 * Las etiquetas a imprimir: cada producto repetido tantas veces como copias pidió.
 * @param {{ datos: DatosDeEtiqueta, copias: number }[]} lista
 * @returns {DatosDeEtiqueta[]}
 */
export function etiquetasParaImprimir(lista) {
  return lista.flatMap(({ datos, copias }) =>
    Array.from({ length: Math.min(Math.max(copias, 0), MAXIMO_COPIAS) }, () => datos),
  );
}

/**
 * La fecha que va en la etiqueta ("24/11/2026"): la de impresión, para saber si está vieja.
 * @param {Date} [fecha]
 */
export function fechaDeLaEtiqueta(fecha = new Date()) {
  return fecha.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
