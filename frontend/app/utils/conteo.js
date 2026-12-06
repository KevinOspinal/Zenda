// @ts-check
// Lógica del conteo físico de inventario que no depende de la pantalla (en SuperZenda se
// escanea; en un restaurante se escribe en una lista):
// - Las líneas del conteo mientras se escanea: agregar un producto (escanearlo otra vez suma
//   uno), cambiar lo contado y revisar que todo esté bien antes de enviarlo.
// - El resumen de lo que respondió el API: cuántos coincidieron, cuántos faltaron o sobraron.
// El conteo es "a ciegas": la pantalla no muestra lo que dice el sistema mientras se cuenta, así
// lo contado no se acomoda a lo esperado. Las diferencias se ven al enviarlo.
// Son funciones puras, sin Vue ni el API, para probarlas fácil (tests/unit/conteo.test.js).
import { Decimal, aDecimal } from './dinero.js';
import { normalizarNumero } from './compras.js';
import { datosDeUnidad } from './productos.js';

/** @typedef {import('./productos.js').UnidadVenta} UnidadVenta */

/**
 * Un producto del conteo en la pantalla.
 * @typedef {object} LineaDeConteo
 * @property {string} productoId
 * @property {string} nombre
 * @property {string | null} marca
 * @property {UnidadVenta} unidad
 * @property {string} contado Como se escribe en el campo (con punto o coma decimal).
 */

/**
 * Un producto en la respuesta de POST /inventario/conteos.
 * @typedef {object} ItemContado
 * @property {string} productoId
 * @property {string} nombre
 * @property {string} antes Lo que decía el sistema.
 * @property {string} contado
 * @property {string} diferencia contado − antes (negativo si faltó).
 */

/** Productos que caben en un conteo (como en el backend). */
export const MAXIMO_PRODUCTOS_POR_CONTEO = 500;

const MAXIMO_CONTADO = new Decimal('999999999.999');

/**
 * Agrega un producto al conteo, arriba. Si ya estaba, la línea sube al principio y se le suma
 * `cantidad` (o una unidad, si va por unidades). Lo que se pesa entra vacío para escribir el peso.
 * @param {LineaDeConteo[]} lineas
 * @param {{ id: string, nombre: string, marca?: string | null, unidad?: string,
 *   controlaStock?: boolean }} producto Como lo manda GET /productos/codigo/:codigo.
 * @param {string | null} [cantidad] "12*" antes del código, o el peso de una etiqueta.
 * @returns {{ lineas: LineaDeConteo[] } | { error: string }}
 */
export function agregarAlConteo(lineas, producto, cantidad = null) {
  if (!producto.controlaStock) {
    return { error: `${producto.nombre} no controla inventario: no se cuenta.` };
  }
  const unidad = /** @type {UnidadVenta} */ (producto.unidad ?? 'unidad');
  const aGranel = datosDeUnidad(unidad).aGranel;
  const suma = cantidad ?? (aGranel ? null : '1');

  const existente = lineas.find((linea) => linea.productoId === producto.id);
  if (existente) {
    const contado =
      suma && !problemaDeContado(existente)
        ? aDecimal(normalizarNumero(existente.contado)).plus(suma).toString()
        : (suma ?? existente.contado);
    const otras = lineas.filter((linea) => linea !== existente);
    return { lineas: [{ ...existente, contado }, ...otras] };
  }
  if (lineas.length >= MAXIMO_PRODUCTOS_POR_CONTEO) {
    return {
      error: `Un conteo tiene máximo ${MAXIMO_PRODUCTOS_POR_CONTEO} productos: envía este y empieza otro.`,
    };
  }
  /** @type {LineaDeConteo} */
  const nueva = {
    productoId: producto.id,
    nombre: producto.nombre,
    marca: producto.marca ?? null,
    unidad,
    contado: suma ?? '',
  };
  return { lineas: [nueva, ...lineas] };
}

/**
 * El problema de lo contado en una línea, o null si está bien. Cero vale: no quedó nada.
 * @param {Pick<LineaDeConteo, 'contado' | 'unidad'>} linea
 */
export function problemaDeContado({ contado, unidad }) {
  const limpio = normalizarNumero(contado);
  if (!limpio) return 'Escribe cuánto hay';
  if (!/^\d{1,9}(\.\d{1,3})?$/.test(limpio)) return 'Cantidad no válida';
  if (!datosDeUnidad(unidad).aGranel && !aDecimal(limpio).isInteger()) {
    return 'Sin decimales: va por unidades';
  }
  if (aDecimal(limpio).greaterThan(MAXIMO_CONTADO)) return 'Cantidad demasiado grande';
  return null;
}

/**
 * Indica si el conteo se puede enviar: tiene productos y todos tienen lo contado bien escrito.
 * @param {LineaDeConteo[]} lineas
 */
export function conteoListo(lineas) {
  return lineas.length > 0 && lineas.every((linea) => !problemaDeContado(linea));
}

/**
 * Los productos como los recibe POST /inventario/conteos.
 * @param {LineaDeConteo[]} lineas
 */
export function itemsDelConteoParaApi(lineas) {
  return lineas.map((linea) => ({
    productoId: linea.productoId,
    contado: aDecimal(normalizarNumero(linea.contado)).toString(),
  }));
}

/**
 * Lo que dejó el conteo: los que no coincidieron (primero los que más faltaron) y cuántos
 * faltaron, sobraron o coincidieron.
 * @param {ItemContado[]} items
 */
export function resumenDelConteo(items) {
  const conDiferencia = items
    .filter((item) => !aDecimal(item.diferencia).isZero())
    .sort((a, b) => aDecimal(a.diferencia).comparedTo(aDecimal(b.diferencia)));
  return {
    conDiferencia,
    faltaron: conDiferencia.filter((item) => aDecimal(item.diferencia).isNegative()).length,
    sobraron: conDiferencia.filter((item) => aDecimal(item.diferencia).isPositive()).length,
    coincidieron: items.length - conDiferencia.length,
  };
}
