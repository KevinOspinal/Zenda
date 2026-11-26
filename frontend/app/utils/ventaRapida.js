// @ts-check
// La venta de la caja rápida de SuperZenda mientras se escanea. Vive en la caja (responde al
// instante, sin esperar al servidor) y llega completa al API cuando se cobra (POST /ventas).
//
// Las cuentas son las mismas del backend: cada línea vale precio × cantidad redondeado a 2
// decimales "a la par" y el total es la suma de las líneas. Así el total que ve el cliente es
// el que se cobra; si un precio cambió mientras se vendía, el API responde TOTAL_CAMBIO.
import { Decimal, aDecimal, sumar } from './dinero.js';
import { datosDeUnidad } from './productos.js';

/** @typedef {import('./productos.js').UnidadVenta} UnidadVenta */

/**
 * Una línea de la venta.
 * @typedef {object} LineaDeVenta
 * @property {string} id Identifica la línea en la pantalla (dos líneas pueden ser del mismo
 *   producto: dos bolsas de tomate pesadas aparte).
 * @property {string} productoId
 * @property {string} nombre
 * @property {string | null} marca
 * @property {string} precio Precio de una unidad (o de un kilo), como lo manda el API.
 * @property {UnidadVenta} unidad
 * @property {string} cantidad Unidades, o el peso en la unidad del producto ("1.250" kg).
 * @property {boolean} pesado Se pesó (etiqueta de la balanza o peso escrito): no se junta con
 *   otras líneas del mismo producto ni se le suman unidades.
 */

/**
 * Una venta guardada para seguir después (el cliente olvidó algo y deja pasar al siguiente).
 * @typedef {object} VentaEnEspera
 * @property {string} uuidVenta El mismo de la venta: al cobrarla no se duplica.
 * @property {LineaDeVenta[]} lineas
 * @property {string} guardadaEn Fecha ISO.
 */

/** Máximo de líneas de una venta (como en el backend). */
export const MAXIMO_LINEAS = 300;
/** Ventas que se pueden dejar en espera a la vez en una caja. */
export const MAXIMO_EN_ESPERA = 5;
/** Lo máximo que se multiplica con "3*" antes de escanear. */
export const MAXIMO_MULTIPLICADOR = 999;
/** Lo máximo que acepta el API en una cantidad (6 dígitos enteros). */
const MAXIMO_CANTIDAD = new Decimal('999999.999');

/**
 * Lee lo que llega al campo de escaneo. El cajero puede escribir la cantidad y un asterisco
 * antes de escanear: "3*7702001042106" son 3 unidades de ese producto. Para lo que se pesa a
 * mano también sirve un peso: "1,25*4011" es 1,25 kg del PLU 4011.
 * @param {string} texto
 * @returns {{ cantidad: string | null, codigo: string } | null} La cantidad (con punto
 *   decimal) y el código; null si el texto no tiene sentido ("0*", "abc*").
 */
export function leerEntrada(texto) {
  const limpio = texto.trim();
  const conCantidad = /^(\d{1,6}(?:[.,]\d{1,3})?)\s*[*xX]\s*(.*)$/.exec(limpio);
  if (!conCantidad) {
    if (/[*]/.test(limpio)) return null;
    return { cantidad: null, codigo: limpio };
  }
  const cantidad = /** @type {string} */ (conCantidad[1]).replace(',', '.');
  if (aDecimal(cantidad).lessThanOrEqualTo(0)) return null;
  return { cantidad, codigo: /** @type {string} */ (conCantidad[2]).trim() };
}

/**
 * Revisa una cantidad para un producto: lo que se vende por unidades va sin decimales y con
 * máximo MAXIMO_MULTIPLICADOR; lo que se pesa admite hasta 3 decimales.
 * @param {string} cantidad Con punto decimal.
 * @param {UnidadVenta} unidad
 * @returns {string | null} El problema, o null si está bien.
 */
export function problemaDeCantidad(cantidad, unidad) {
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(cantidad) || aDecimal(cantidad).lessThanOrEqualTo(0)) {
    return 'La cantidad no es válida.';
  }
  const valor = aDecimal(cantidad);
  if (!datosDeUnidad(unidad).aGranel) {
    if (!valor.isInteger()) return 'Este producto se vende por unidades: sin decimales.';
    if (valor.greaterThan(MAXIMO_MULTIPLICADOR)) {
      return `Máximo ${MAXIMO_MULTIPLICADOR} unidades de una vez.`;
    }
  }
  if (valor.greaterThan(MAXIMO_CANTIDAD)) return 'La cantidad es demasiado grande.';
  return null;
}

/**
 * Lo que vale una línea: precio × cantidad, redondeado a 2 decimales "a la par" (como el
 * backend).
 * @param {Pick<LineaDeVenta, 'precio' | 'cantidad'>} linea
 */
export function subtotalDeLinea(linea) {
  return aDecimal(linea.precio).times(linea.cantidad).toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
}

/**
 * Total de la venta: la suma de sus líneas.
 * @param {Pick<LineaDeVenta, 'precio' | 'cantidad'>[]} lineas
 */
export function totalDeVenta(lineas) {
  return sumar(lineas.map(subtotalDeLinea));
}

/**
 * Cuántos artículos lleva la venta: las unidades de lo que se vende por unidades y una por
 * cada línea pesada (una bolsa de tomate es un artículo, pese lo que pese).
 * @param {LineaDeVenta[]} lineas
 */
export function articulosDeVenta(lineas) {
  return lineas.reduce(
    (total, linea) =>
      total + (datosDeUnidad(linea.unidad).aGranel ? 1 : aDecimal(linea.cantidad).toNumber()),
    0,
  );
}

/**
 * "1 artículo" o "3 artículos".
 * @param {number} cantidad
 */
export function textoDeArticulos(cantidad) {
  return `${cantidad} ${cantidad === 1 ? 'artículo' : 'artículos'}`;
}

/**
 * Agrega un producto a la venta. Si ya estaba y se vende por unidades, suma a su línea (así la
 * lista no se llena de "Leche, Leche, Leche"); lo pesado va siempre en una línea nueva.
 * No cambia la lista que recibe: devuelve otra.
 * @param {LineaDeVenta[]} lineas
 * @param {{ id: string, nombre: string, marca?: string | null, precio: string,
 *   unidad?: string | null }} producto Como lo manda el API.
 * @param {{ cantidad: string, pesado: boolean, idNuevo: string }} datos idNuevo: el id de la
 *   línea si hay que crearla.
 * @returns {{ lineas: LineaDeVenta[], lineaId: string } | { error: string }} La lista nueva y
 *   la línea que cambió, o el problema.
 */
export function agregarALaVenta(lineas, producto, { cantidad, pesado, idNuevo }) {
  const unidad = /** @type {UnidadVenta} */ (producto.unidad ?? 'unidad');
  const problema = problemaDeCantidad(cantidad, unidad);
  if (problema) return { error: problema };

  // 1. Por unidades y ya en la venta: se suma a su línea.
  const existente = pesado
    ? undefined
    : lineas.find((linea) => linea.productoId === producto.id && !linea.pesado);
  if (existente) {
    const nueva = aDecimal(existente.cantidad).plus(cantidad).toString();
    const problemaDeLaSuma = problemaDeCantidad(nueva, unidad);
    if (problemaDeLaSuma) return { error: problemaDeLaSuma };
    return {
      lineas: lineas.map((linea) =>
        linea.id === existente.id ? { ...linea, cantidad: nueva } : linea,
      ),
      lineaId: existente.id,
    };
  }

  // 2. Línea nueva, si cabe.
  if (lineas.length >= MAXIMO_LINEAS) {
    return { error: `Una venta lleva máximo ${MAXIMO_LINEAS} productos distintos.` };
  }
  /** @type {LineaDeVenta} */
  const linea = {
    id: idNuevo,
    productoId: producto.id,
    nombre: producto.nombre,
    marca: producto.marca ?? null,
    precio: producto.precio,
    unidad,
    cantidad: aDecimal(cantidad).toString(),
    pesado,
  };
  return { lineas: [...lineas, linea], lineaId: linea.id };
}

/**
 * Cambia la cantidad de una línea. No cambia la lista que recibe: devuelve otra.
 * @param {LineaDeVenta[]} lineas
 * @param {string} lineaId
 * @param {string} cantidad La cantidad nueva (mayor que cero).
 * @returns {{ lineas: LineaDeVenta[] } | { error: string }}
 */
export function cambiarCantidadDeLinea(lineas, lineaId, cantidad) {
  const linea = lineas.find((actual) => actual.id === lineaId);
  if (!linea) return { error: 'Ese producto ya no está en la venta.' };
  const problema = problemaDeCantidad(cantidad, linea.unidad);
  if (problema) return { error: problema };
  return {
    lineas: lineas.map((actual) =>
      actual.id === lineaId ? { ...actual, cantidad: aDecimal(cantidad).toString() } : actual,
    ),
  };
}

/**
 * Pone al día el nombre y el precio de las líneas con los productos como están ahora (después
 * de un TOTAL_CAMBIO). Devuelve también qué productos cambiaron de precio.
 * @param {LineaDeVenta[]} lineas
 * @param {{ id: string, nombre: string, marca?: string | null, precio: string }[]} productos
 * @returns {{ lineas: LineaDeVenta[], cambiaron: { nombre: string, antes: string,
 *   ahora: string }[] }}
 */
export function actualizarPrecios(lineas, productos) {
  const porId = new Map(productos.map((producto) => [producto.id, producto]));
  /** @type {{ nombre: string, antes: string, ahora: string }[]} */
  const cambiaron = [];
  const actualizadas = lineas.map((linea) => {
    const producto = porId.get(linea.productoId);
    if (!producto) return linea;
    if (!aDecimal(producto.precio).equals(aDecimal(linea.precio))) {
      // Un producto en varias líneas (pesado dos veces) se avisa una vez.
      if (!cambiaron.some((cambio) => cambio.nombre === producto.nombre)) {
        cambiaron.push({ nombre: producto.nombre, antes: linea.precio, ahora: producto.precio });
      }
    }
    return {
      ...linea,
      nombre: producto.nombre,
      marca: producto.marca ?? null,
      precio: producto.precio,
    };
  });
  return { lineas: actualizadas, cambiaron };
}

/**
 * Los productos de la venta como los pide el API (POST /ventas y POST /autorizaciones).
 * @param {Pick<LineaDeVenta, 'productoId' | 'cantidad'>[]} lineas
 */
export function itemsParaApi(lineas) {
  return lineas.map(({ productoId, cantidad }) => ({ productoId, cantidad }));
}

/**
 * Revisa una venta guardada en el dispositivo: si el almacenamiento trae algo dañado o de una
 * versión anterior, se descarta en vez de romper la caja.
 * @param {unknown} guardada
 * @returns {guardada is LineaDeVenta[]}
 */
export function sonLineasValidas(guardada) {
  return (
    Array.isArray(guardada) &&
    guardada.length <= MAXIMO_LINEAS &&
    guardada.every(
      (linea) =>
        linea &&
        typeof linea === 'object' &&
        typeof linea.id === 'string' &&
        typeof linea.productoId === 'string' &&
        typeof linea.nombre === 'string' &&
        typeof linea.precio === 'string' &&
        typeof linea.cantidad === 'string' &&
        typeof linea.unidad === 'string' &&
        typeof linea.pesado === 'boolean' &&
        problemaDeCantidad(linea.cantidad, linea.unidad) === null,
    )
  );
}
