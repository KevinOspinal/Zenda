// @ts-check
// El informe del periodo en Excel de SuperZenda (GET /reportes/excel): un libro con un resumen
// (tarjetas con las cifras, ventas por categoría y el contenido) y seis hojas de detalle, más la
// de promociones si el plan las trae o si se usó alguna.
//
// El resumen no copia cifras: las lee con fórmulas de las otras hojas. Así, si el dueño corrige
// algo en el detalle, el resumen se pone al día solo.
import ExcelJS from 'exceljs';
import { COLOR, FORMATO, hojaNueva } from './estiloDelExcel.js';
import { DESCRIPCION_PROMOCIONES, HOJA_PROMOCIONES, hojaPromociones } from './hojaPromociones.js';
import {
  HOJAS,
  hojaCierres,
  hojaMargen,
  hojaMediosDePago,
  hojaMovimientos,
  hojaProductos,
  hojaVentasPorDia,
} from './hojasDelInforme.js';
import {
  categoriasDeMayorAMenor,
  contenidoDelLibro,
  dibujarTarjetas,
  franjaDelResumen,
  tablaDelResumen,
  textoDelPeriodo,
} from './piezasDelResumen.js';

// Los textos del periodo y el nombre del archivo son los mismos en los dos informes.
export { nombreDelInforme, textoDelPeriodo } from './piezasDelResumen.js';

/** @typedef {import('./hojasDelInforme.js').Datos} Datos */
/** @typedef {import('./estiloDelExcel.js').Hoja} Hoja */

/**
 * Arma el libro y lo devuelve como archivo .xlsx.
 * @param {Datos} datos
 * @returns {Promise<Buffer>}
 */
export async function crearInformeExcel(datos) {
  const periodo = textoDelPeriodo(datos.rango.desde, datos.rango.hasta);
  const textos = {
    negocio: datos.negocio.nombre,
    subtitulo: `${datos.negocio.nombre} · ${periodo}`,
  };

  const libro = new ExcelJS.Workbook();
  libro.creator = 'SuperZenda';
  libro.title = `Informe de ventas · ${datos.negocio.nombre}`;
  libro.created = datos.generadoEn;
  // Excel recalcula todas las fórmulas al abrirlo (ExcelJS no guarda sus resultados).
  libro.calcProperties.fullCalcOnLoad = true;

  // El resumen va primero, pero se llena al final: lee dónde quedaron los totales de las demás.
  const resumen = hojaNueva(libro, HOJAS.resumen, {
    negocio: textos.negocio,
    filaEncabezado: 0,
    vertical: true,
    color: COLOR.indigo700,
  });
  const posiciones = {
    dias: hojaVentasPorDia(libro, datos, textos),
    productos: hojaProductos(libro, datos, textos),
    margen: hojaMargen(libro, datos, textos),
    cierres: hojaCierres(libro, datos, textos),
    pagos: hojaMediosDePago(libro, datos, textos),
    movimientos: hojaMovimientos(libro, datos, textos),
  };
  if (datos.promociones) hojaPromociones(libro, datos.promociones, textos);
  llenarResumen(resumen, datos, posiciones, periodo);

  return Buffer.from(await libro.xlsx.writeBuffer());
}

/**
 * La hoja del resumen: la franja con el negocio, las tarjetas, las ventas por categoría y el
 * contenido del libro con enlaces.
 * @param {Hoja} hoja
 * @param {Datos} datos
 * @param {any} posiciones Dónde quedó cada tabla (lo que devuelve cada hoja).
 * @param {string} periodo
 */
function llenarResumen(hoja, datos, posiciones, periodo) {
  // 1. La franja índigo de arriba.
  franjaDelResumen(hoja, { ...datos, periodo });

  // 2. Las tarjetas: cada una lee su cifra de otra hoja.
  dibujarTarjetas(hoja, tarjetas(datos, posiciones));

  // 3. Ventas por categoría (suman los productos y el margen) y 4. el contenido del libro.
  const filaTotal = ventasPorCategoria(hoja, datos, posiciones, 16);
  contenidoDelLibro(
    hoja,
    filaTotal + 2,
    datos.promociones ? [...CONTENIDO, [HOJA_PROMOCIONES, DESCRIPCION_PROMOCIONES]] : CONTENIDO,
  );
}

/**
 * Las ocho tarjetas del resumen: cada una lee su cifra de otra hoja.
 * @param {Datos} datos
 * @param {any} posiciones
 * @returns {import('./piezasDelResumen.js').Tarjeta[]}
 */
function tarjetas(datos, posiciones) {
  const de = (/** @type {string} */ nombre) => `'${nombre}'!`;
  const dias = de(HOJAS.dias);
  const movimientos = de(HOJAS.movimientos);
  const { totales: totalDias } = posiciones.dias;
  const { totales: totalMargen } = posiciones.margen;
  const { primera: pc, ultima: uc, totales: totalCierres } = posiciones.cierres;
  const tipo = posiciones.movimientos.filaDeTipo;
  const cantidadDeDias = datos.dias.length;

  return [
    {
      titulo: 'Ventas netas',
      valor: { formula: `${dias}F${totalDias}` },
      formato: FORMATO.pesos,
      detalle: { formula: `${dias}D${totalDias}` },
      formatoDetalle: '"Brutas: $ "#,##0',
    },
    {
      titulo: 'Número de ventas',
      valor: { formula: `${dias}C${totalDias}` },
      formato: FORMATO.entero,
      detalle:
        cantidadDeDias > 1 ? { formula: `${dias}C${totalDias}/${cantidadDeDias}` } : 'En el día',
      formatoDetalle: cantidadDeDias > 1 ? '#,##0" al día en promedio"' : 'General',
    },
    {
      titulo: 'Ticket promedio',
      valor: { formula: `${dias}I${totalDias}` },
      formato: FORMATO.pesos,
      detalle: 'Lo que gasta cada cliente',
    },
    {
      titulo: 'Margen',
      valor: { formula: `${de(HOJAS.margen)}F${totalMargen}` },
      formato: FORMATO.pesos,
      detalle: { formula: `${de(HOJAS.margen)}G${totalMargen}` },
      formatoDetalle: '0.0%" de lo vendido sin impuesto"',
    },
    {
      titulo: 'Devoluciones',
      valor: { formula: `${movimientos}F${tipo['Devolución']}+${movimientos}F${tipo.Cambio}` },
      formato: FORMATO.pesos,
      detalle: { formula: `${movimientos}B${tipo['Devolución']}+${movimientos}B${tipo.Cambio}` },
      formatoDetalle: '[=1]0" devolución o cambio";0" devoluciones y cambios"',
    },
    {
      titulo: 'Anulaciones',
      valor: { formula: `${movimientos}F${tipo['Anulación']}` },
      formato: FORMATO.pesos,
      detalle: { formula: `${movimientos}B${tipo['Anulación']}` },
      formatoDetalle: '[=1]0" venta anulada";0" ventas anuladas"',
    },
    {
      titulo: 'Mermas (a costo)',
      valor: { formula: `${movimientos}F${tipo.Merma}` },
      formato: FORMATO.pesos,
      detalle: { formula: `${movimientos}B${tipo.Merma}` },
      formatoDetalle: '[=1]0" registro";0" registros"',
    },
    {
      titulo: 'Diferencias de caja',
      valor: { formula: `${de(HOJAS.cierres)}K${totalCierres}` },
      formato: FORMATO.pesos,
      detalle: datos.cierres.length
        ? { formula: `COUNTIF(${de(HOJAS.cierres)}L${pc}:L${uc},"<>Cuadró")` }
        : 'Ninguna caja cerró',
      formatoDetalle: datos.cierres.length
        ? '[=1]0" cierre no cuadró";0" cierres no cuadraron"'
        : 'General',
    },
  ];
}

/**
 * Ventas por categoría, de la que más vende a la que menos, con barras y su margen.
 * @param {Hoja} hoja
 * @param {Datos} datos
 * @param {any} posiciones
 * @param {number} filaTitulo
 * @returns {number} La fila de los totales.
 */
function ventasPorCategoria(hoja, datos, posiciones, filaTitulo) {
  const categorias = categoriasDeMayorAMenor(datos.productos);
  const rango = (
    /** @type {string} */ nombreHoja,
    /** @type {any} */ pos,
    /** @type {string} */ col,
  ) => `'${nombreHoja}'!$${col}$${pos.primera}:$${col}$${pos.ultima}`;
  const productos = (/** @type {string} */ col) =>
    rango(HOJAS.productos, posiciones.productos, col);
  const margen = (/** @type {string} */ col) => rango(HOJAS.margen, posiciones.margen, col);

  return tablaDelResumen(hoja, {
    filaTitulo,
    titulo: 'Ventas por categoría',
    columnas: [
      ['Categoría', 2, 3, 'left'],
      ['Ventas netas', 4, 5, 'right'],
      ['Participación', 6, 7, 'left'],
      ['Margen', 8, 8, 'right'],
      ['Margen %', 9, 9, 'right'],
    ],
    filas: categorias.length,
    vacia: 'No se vendió nada en este periodo.',
    columnaConBarras: 6,
    valores: (f, i, filaTotal) => {
      // La base del margen % es lo vendido con costo (como en la hoja de margen).
      const ventaConCosto = `SUMIFS(${margen('D')},${margen('B')},B${f},${margen('E')},"<>")`;
      return [
        [2, categorias[i], 'General'],
        [4, { formula: `SUMIF(${productos('C')},B${f},${productos('F')})` }, FORMATO.pesos],
        [6, { formula: `IF($D$${filaTotal}=0,0,D${f}/$D$${filaTotal})` }, FORMATO.porcentaje],
        [8, { formula: `SUMIF(${margen('B')},B${f},${margen('F')})` }, FORMATO.pesos],
        [9, { formula: `IF(${ventaConCosto}=0,0,H${f}/${ventaConCosto})` }, FORMATO.porcentaje],
      ];
    },
    totales: (p, u) => [
      [2, 'Total', 'General'],
      [4, { formula: `SUM(D${p}:D${u})` }, FORMATO.pesos],
      [6, { formula: `SUM(F${p}:F${u})` }, FORMATO.porcentaje],
      [8, { formula: `SUM(H${p}:H${u})` }, FORMATO.pesos],
      [9, { formula: `'${HOJAS.margen}'!G${posiciones.margen.totales}` }, FORMATO.porcentaje],
    ],
  });
}

/** Qué trae el libro: [hoja, descripción]. */
const CONTENIDO = /** @type {[string, string][]} */ ([
  [HOJAS.dias, 'Ventas brutas, devoluciones, netas, base, impuesto y ticket promedio de cada día.'],
  [HOJAS.productos, 'Del más vendido al menos vendido, con su participación y su clase ABC.'],
  [HOJAS.margen, 'Cuánto deja cada producto: venta sin impuesto, costo y margen.'],
  [HOJAS.cierres, 'El arqueo de cada caja y cada cajero: faltantes y sobrantes.'],
  [
    HOJAS.pagos,
    'Efectivo, tarjeta, transferencia y puntos de cada día, para cuadrar con el banco.',
  ],
  [HOJAS.movimientos, 'Devoluciones, cambios, anulaciones y mermas, con quién las autorizó.'],
]);
