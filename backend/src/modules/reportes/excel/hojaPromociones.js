// @ts-check
// La hoja de las promociones, igual en el informe de Zenda (restaurantes) y en el de SuperZenda:
// cuánto se descontó con cada promoción en el periodo y en cuántas cuentas se usó. Va en el libro
// si el plan trae las promociones o si se usó alguna en el periodo.
import { aDecimal } from '../../../lib/dinero.js';
import { FORMATO, barras, encabezadoDeHoja, hojaNueva, tabla } from './estiloDelExcel.js';

/** @typedef {import('./estiloDelExcel.js').Libro} Libro */
/** @typedef {Awaited<ReturnType<typeof import('../promocionesDelPeriodo.service.js').obtenerPromocionesDelPeriodo>>} PromocionesDelPeriodo */

/** El nombre de la hoja (el resumen lo usa en su contenido). */
export const HOJA_PROMOCIONES = 'Promociones';

/** Lo que dice el contenido del resumen de esta hoja. */
export const DESCRIPCION_PROMOCIONES =
  'Cuánto se descontó con cada promoción y en cuántas cuentas se usó.';

/**
 * La hoja de las promociones: promoción, producto, cuentas, lo descontado y lo descontado por
 * cuenta, de la que más descontó a la que menos.
 * @param {Libro} libro
 * @param {PromocionesDelPeriodo} promociones
 * @param {{ negocio: string, subtitulo: string }} textos
 */
export function hojaPromociones(libro, promociones, textos) {
  const filas = promociones.promociones;
  const hoja = hojaNueva(libro, HOJA_PROMOCIONES, { negocio: textos.negocio, vertical: true });
  encabezadoDeHoja(hoja, {
    titulo: 'Promociones',
    subtitulo: textos.subtitulo,
    descripcion:
      'Cuánto se descontó con cada promoción y en cuántas cuentas se usó. Las ventas de las demás hojas ya traen restado el descuento: este es el detalle, no se resta otra vez. En el total, una cuenta con dos promociones cuenta una vez.',
    columnas: 5,
  });
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Promoción', ancho: 30 },
      { titulo: 'Producto', ancho: 28 },
      { titulo: 'Cuentas', ancho: 11, formato: FORMATO.entero, alinear: 'right' },
      { titulo: 'Descontado', ancho: 17, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Por cuenta', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
    ],
    filas: filas.length,
    vacia: 'No se usó ninguna promoción en este periodo.',
    valores: (f, i) => {
      const fila = filas[i];
      return [
        fila.nombre,
        fila.producto,
        fila.cuentas,
        aDecimal(fila.descuento).toNumber(),
        { formula: `IF(C${f}=0,0,D${f}/C${f})` },
      ];
    },
    // Las cuentas del total no se suman: una cuenta con dos promociones contaría dos veces.
    totales: (p, u) => [
      'Total',
      '',
      promociones.cuentas,
      { formula: `SUM(D${p}:D${u})` },
      { formula: `IF(C${u + 1}=0,0,D${u + 1}/C${u + 1})` },
    ],
  });
  if (filas.length) barras(hoja, `D${posicion.primera}:D${posicion.ultima}`);
  return posicion;
}
