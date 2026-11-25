// @ts-check
// El catálogo de la caja guardado en el equipo (ver base.js): con él se escanea sin internet.
// Se busca en el mismo orden que el API (GET /productos/codigo/:codigo): código de barras,
// etiqueta de la balanza y PLU escrito a mano.
import { cantidadDeLaEtiqueta, leerEtiquetaDeBalanza, normalizarPlu } from '../utils/balanza.js';
import { baseLocal, copiaParaGuardar, hayBaseLocal } from './base.js';

/**
 * Reemplaza el catálogo del negocio por el que mandó el API.
 * @param {string} tenantId
 * @param {any[]} productos Como los manda GET /productos.
 */
export async function guardarCatalogo(tenantId, productos) {
  if (!hayBaseLocal()) return;
  const base = baseLocal();
  const tabla = base.table('productos');
  await base.transaction('rw', tabla, async () => {
    await tabla.where('tenantId').equals(tenantId).delete();
    await tabla.bulkPut(copiaParaGuardar(productos).map((producto) => ({ ...producto, tenantId })));
  });
}

/**
 * El producto de un código, del catálogo del equipo. Null si no está.
 * @param {string} tenantId
 * @param {string} codigo
 * @param {number} digitosPlu Los de las etiquetas de la balanza del negocio.
 * @returns {Promise<any | null>} Como lo manda el API (con `cantidadEtiqueta` si es de la balanza).
 */
export async function buscarEnCatalogo(tenantId, codigo, digitosPlu) {
  if (!hayBaseLocal()) return null;
  const tabla = baseLocal().table('productos');

  // 1. Por código de barras (hay productos con códigos propios que empiezan por 2).
  const conElCodigo = await tabla.where('codigos').equals(codigo).toArray();
  const porCodigo = conElCodigo.find((producto) => producto.tenantId === tenantId);
  if (porCodigo) return porCodigo;

  // 2. Por etiqueta de la balanza: su PLU dice el producto y su peso, la cantidad.
  const etiqueta = leerEtiquetaDeBalanza(codigo, digitosPlu);
  if (etiqueta) {
    const producto = await tabla.get({ tenantId, plu: normalizarPlu(etiqueta.plu) });
    if (!producto) return null;
    const cantidadEtiqueta = cantidadDeLaEtiqueta(etiqueta.gramos, producto.unidad);
    return cantidadEtiqueta ? { ...producto, cantidadEtiqueta } : producto;
  }

  // 3. Por PLU escrito a mano.
  if (/^\d{1,6}$/.test(codigo)) {
    return (await tabla.get({ tenantId, plu: normalizarPlu(codigo) })) ?? null;
  }
  return null;
}

/**
 * Guarda un dato de la caja (teclas rápidas, promociones, estado del catálogo).
 * @param {string} tenantId
 * @param {string} clave
 * @param {unknown} valor
 */
export async function guardarDato(tenantId, clave, valor) {
  if (!hayBaseLocal()) return;
  await baseLocal()
    .table('datos')
    .put({ tenantId, clave, valor: copiaParaGuardar(valor) });
}

/**
 * @param {string} tenantId
 * @param {string} clave
 * @returns {Promise<any>} El valor, o undefined si no hay.
 */
export async function leerDato(tenantId, clave) {
  if (!hayBaseLocal()) return undefined;
  return (await baseLocal().table('datos').get({ tenantId, clave }))?.valor;
}
