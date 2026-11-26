// @ts-check
// El informe del periodo en Excel de SuperZenda (GET /reportes/excel): un libro con un resumen
// (tarjetas con las cifras, ventas por categoría y el contenido) y seis hojas de detalle.
//
// El resumen no copia cifras: las lee con fórmulas de las otras hojas. Así, si el dueño corrige
// algo en el detalle, el resumen se pone al día solo.
import ExcelJS from 'exceljs';
import { COLOR, FORMATO, FUENTE, barras, hojaNueva, linea, relleno } from './estiloDelExcel.js';
import {
  HOJAS,
  hojaCierres,
  hojaMargen,
  hojaMediosDePago,
  hojaMovimientos,
  hojaProductos,
  hojaVentasPorDia,
} from './hojasDelInforme.js';

/** @typedef {import('./hojasDelInforme.js').Datos} Datos */
/** @typedef {import('./estiloDelExcel.js').Hoja} Hoja */

const MESES = Object.freeze([
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]);

/**
 * El periodo en palabras: "26 de noviembre de 2026", "Del 1 al 31 de octubre de 2026"...
 * @param {string} desde AAAA-MM-DD
 * @param {string} hasta AAAA-MM-DD
 */
export function textoDelPeriodo(desde, hasta) {
  const partes = (/** @type {string} */ fecha) => {
    const [anio, mes, dia] = fecha.split('-').map(Number);
    return { anio, mes: MESES[mes - 1], dia };
  };
  const a = partes(desde);
  const b = partes(hasta);
  if (desde === hasta) return `${a.dia} de ${a.mes} de ${a.anio}`;
  if (a.anio === b.anio && a.mes === b.mes)
    return `Del ${a.dia} al ${b.dia} de ${b.mes} de ${b.anio}`;
  if (a.anio === b.anio) return `Del ${a.dia} de ${a.mes} al ${b.dia} de ${b.mes} de ${b.anio}`;
  return `Del ${a.dia} de ${a.mes} de ${a.anio} al ${b.dia} de ${b.mes} de ${b.anio}`;
}

/**
 * Cuándo se generó, en hora de Colombia: "26/11/2026 a las 9:40 a. m.".
 * @param {Date} momento
 */
function textoDelMomento(momento) {
  const colombia = new Date(momento.getTime() - 5 * 60 * 60 * 1000);
  const dos = (/** @type {number} */ n) => String(n).padStart(2, '0');
  const horas = colombia.getUTCHours();
  return (
    `${dos(colombia.getUTCDate())}/${dos(colombia.getUTCMonth() + 1)}/${colombia.getUTCFullYear()}` +
    ` a las ${horas % 12 || 12}:${dos(colombia.getUTCMinutes())} ${horas < 12 ? 'a. m.' : 'p. m.'}`
  );
}

/**
 * El nombre del archivo: informe-2026-10-01-a-2026-10-31.xlsx (o de un solo día).
 * @param {{ desde: string, hasta: string }} rango
 */
export function nombreDelInforme({ desde, hasta }) {
  return desde === hasta ? `informe-${desde}.xlsx` : `informe-${desde}-a-${hasta}.xlsx`;
}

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
  hoja.getColumn(1).width = 2;
  for (let c = 2; c <= 9; c++) hoja.getColumn(c).width = 17;
  hoja.getColumn(10).width = 2;

  // 1. La franja índigo de arriba.
  const negocio = [datos.negocio.nombre, `NIT ${datos.negocio.nit}`, datos.negocio.ciudad]
    .filter(Boolean)
    .join(' · ');
  const generado = `Generado${datos.generadoPor ? ` por ${datos.generadoPor}` : ''} el ${textoDelMomento(datos.generadoEn)}`;
  /** @type {[string, number, boolean, string, number][]} */
  const franja = [
    ['Informe de ventas', 22, true, COLOR.blanco, 34],
    [negocio, 11, true, COLOR.indigo100, 20],
    [`${periodo} · ${generado}`, 10, false, COLOR.indigo200, 20],
  ];
  hoja.getRow(1).height = 10;
  franja.forEach(([texto, tamano, negrita, color, alto], i) => {
    const f = 2 + i;
    hoja.mergeCells(f, 2, f, 9);
    const celda = hoja.getCell(f, 2);
    celda.value = texto;
    celda.font = { name: FUENTE, size: tamano, bold: negrita, color: { argb: color } };
    celda.alignment = { vertical: 'middle', indent: 1 };
    hoja.getRow(f).height = alto;
    for (let c = 2; c <= 9; c++) hoja.getCell(f, c).fill = relleno(COLOR.indigo700);
  });
  hoja.getRow(5).height = 8;
  for (let c = 2; c <= 9; c++) hoja.getCell(5, c).fill = relleno(COLOR.indigo700);

  // 2. Las tarjetas: cada una lee su cifra de otra hoja.
  tarjetas(hoja, datos, posiciones);

  // 3. Ventas por categoría (suman los productos y el margen) y 4. el contenido del libro.
  const filaTotal = ventasPorCategoria(hoja, datos, posiciones, 16);
  contenido(hoja, filaTotal + 2);
}

/**
 * Ocho tarjetas en dos filas de cuatro: título, cifra y un detalle.
 * @param {Hoja} hoja
 * @param {Datos} datos
 * @param {any} posiciones
 */
function tarjetas(hoja, datos, posiciones) {
  const de = (/** @type {string} */ nombre) => `'${nombre}'!`;
  const dias = de(HOJAS.dias);
  const movimientos = de(HOJAS.movimientos);
  const { totales: totalDias } = posiciones.dias;
  const { totales: totalMargen } = posiciones.margen;
  const { primera: pc, ultima: uc, totales: totalCierres } = posiciones.cierres;
  const tipo = posiciones.movimientos.filaDeTipo;
  const cantidadDeDias = datos.dias.length;

  // [título, cifra, formato, detalle, formato del detalle]: el detalle es una fórmula con un
  // formato que lleva el texto, para no depender del idioma de Excel (TEXTO() sí depende).
  // "[=1]" elige el singular cuando la cifra es 1: "1 venta anulada", "3 ventas anuladas".
  /** @type {[string, import('exceljs').CellValue, string, import('exceljs').CellValue, string][]} */
  const lista = [
    [
      'Ventas netas',
      { formula: `${dias}F${totalDias}` },
      FORMATO.pesos,
      { formula: `${dias}D${totalDias}` },
      '"Brutas: $ "#,##0',
    ],
    [
      'Número de ventas',
      { formula: `${dias}C${totalDias}` },
      FORMATO.entero,
      cantidadDeDias > 1 ? { formula: `${dias}C${totalDias}/${cantidadDeDias}` } : 'En el día',
      cantidadDeDias > 1 ? '#,##0" al día en promedio"' : 'General',
    ],
    [
      'Ticket promedio',
      { formula: `${dias}I${totalDias}` },
      FORMATO.pesos,
      'Lo que gasta cada cliente',
      'General',
    ],
    [
      'Margen',
      { formula: `${de(HOJAS.margen)}F${totalMargen}` },
      FORMATO.pesos,
      { formula: `${de(HOJAS.margen)}G${totalMargen}` },
      '0.0%" de lo vendido sin impuesto"',
    ],
    [
      'Devoluciones',
      { formula: `${movimientos}F${tipo['Devolución']}+${movimientos}F${tipo.Cambio}` },
      FORMATO.pesos,
      { formula: `${movimientos}B${tipo['Devolución']}+${movimientos}B${tipo.Cambio}` },
      '[=1]0" devolución o cambio";0" devoluciones y cambios"',
    ],
    [
      'Anulaciones',
      { formula: `${movimientos}F${tipo['Anulación']}` },
      FORMATO.pesos,
      { formula: `${movimientos}B${tipo['Anulación']}` },
      '[=1]0" venta anulada";0" ventas anuladas"',
    ],
    [
      'Mermas (a costo)',
      { formula: `${movimientos}F${tipo.Merma}` },
      FORMATO.pesos,
      { formula: `${movimientos}B${tipo.Merma}` },
      '[=1]0" registro";0" registros"',
    ],
    [
      'Diferencias de caja',
      { formula: `${de(HOJAS.cierres)}K${totalCierres}` },
      FORMATO.pesos,
      datos.cierres.length
        ? { formula: `COUNTIF(${de(HOJAS.cierres)}L${pc}:L${uc},"<>Cuadró")` }
        : 'Ninguna caja cerró',
      datos.cierres.length ? '[=1]0" cierre no cuadró";0" cierres no cuadraron"' : 'General',
    ],
  ];

  lista.forEach(([titulo, valor, formato, detalle, formatoDetalle], i) => {
    const f = 7 + Math.floor(i / 4) * 4;
    const c = 2 + (i % 4) * 2;
    /** @type {[import('exceljs').CellValue, Partial<import('exceljs').Font>, string, number][]} */
    const partes = [
      [
        titulo.toUpperCase(),
        { name: FUENTE, size: 8, bold: true, color: { argb: COLOR.slate500 } },
        'General',
        18,
      ],
      [
        valor,
        { name: FUENTE, size: 18, bold: true, color: { argb: COLOR.indigo900 } },
        formato,
        30,
      ],
      [detalle, { name: FUENTE, size: 9, color: { argb: COLOR.slate600 } }, formatoDetalle, 18],
    ];
    partes.forEach(([contenidoDeCelda, fuente, numFmt, alto], j) => {
      hoja.mergeCells(f + j, c, f + j, c + 1);
      const celda = hoja.getCell(f + j, c);
      celda.value = contenidoDeCelda;
      celda.font = fuente;
      celda.numFmt = numFmt;
      celda.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      hoja.getRow(f + j).height = alto;
      for (const cc of [c, c + 1]) {
        const parte = hoja.getCell(f + j, cc);
        parte.fill = relleno(COLOR.indigo50);
        parte.border = {
          left: cc === c ? linea(COLOR.indigo700, 'thick') : undefined,
          right: cc === c + 1 ? linea(COLOR.blanco, 'thick') : undefined,
        };
      }
    });
  });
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
  const totalPorCategoria = new Map();
  for (const producto of datos.productos) {
    totalPorCategoria.set(
      producto.categoria,
      (totalPorCategoria.get(producto.categoria) ?? 0) + Number(producto.total),
    );
  }
  const categorias = [...totalPorCategoria.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([nombre]) => nombre);

  const titulo = hoja.getCell(`B${filaTitulo}`);
  titulo.value = 'Ventas por categoría';
  titulo.font = { name: FUENTE, size: 13, bold: true, color: { argb: COLOR.indigo900 } };
  hoja.getRow(filaTitulo).height = 24;

  // Las columnas ocupan pares de celdas combinadas (como las tarjetas).
  /** @type {[string, number, number, 'left' | 'right'][]} */
  const columnas = [
    ['Categoría', 2, 3, 'left'],
    ['Ventas netas', 4, 5, 'right'],
    ['Participación', 6, 7, 'left'],
    ['Margen', 8, 8, 'right'],
    ['Margen %', 9, 9, 'right'],
  ];
  const encabezado = filaTitulo + 1;
  for (const [texto, desde, hasta, alinear] of columnas) {
    if (hasta > desde) hoja.mergeCells(encabezado, desde, encabezado, hasta);
    const celda = hoja.getCell(encabezado, desde);
    celda.value = texto;
    celda.font = { name: FUENTE, size: 10, bold: true, color: { argb: COLOR.blanco } };
    celda.alignment = {
      vertical: 'middle',
      horizontal: alinear,
      indent: alinear === 'left' ? 1 : 0,
    };
    for (let c = desde; c <= hasta; c++)
      hoja.getCell(encabezado, c).fill = relleno(COLOR.indigo700);
  }
  hoja.getRow(encabezado).height = 24;

  const primera = encabezado + 1;
  const filas = Math.max(categorias.length, 1);
  const filaTotal = primera + filas;
  const rango = (
    /** @type {string} */ nombreHoja,
    /** @type {any} */ pos,
    /** @type {string} */ col,
  ) => `'${nombreHoja}'!$${col}$${pos.primera}:$${col}$${pos.ultima}`;
  const productos = (/** @type {string} */ col) =>
    rango(HOJAS.productos, posiciones.productos, col);
  const margen = (/** @type {string} */ col) => rango(HOJAS.margen, posiciones.margen, col);

  /**
   * Una fila de la tabla: [columna, valor, formato, alineación].
   * @param {number} f
   * @param {[number, import('exceljs').CellValue, string, 'left' | 'right'][]} valores
   * @param {boolean} esTotal
   * @param {boolean} alterna
   */
  const escribir = (f, valores, esTotal, alterna) => {
    hoja.getRow(f).height = esTotal ? 22 : 20;
    hoja.mergeCells(f, 2, f, 3);
    hoja.mergeCells(f, 4, f, 5);
    hoja.mergeCells(f, 6, f, 7);
    for (const [c, valor, numFmt, alinear] of valores) {
      const celda = hoja.getCell(f, c);
      celda.value = valor;
      celda.numFmt = numFmt;
      celda.alignment = {
        vertical: 'middle',
        horizontal: alinear,
        indent: alinear === 'left' ? 1 : 0,
      };
    }
    for (let c = 2; c <= 9; c++) {
      const celda = hoja.getCell(f, c);
      celda.font = esTotal
        ? { name: FUENTE, size: 10, bold: true, color: { argb: COLOR.indigo900 } }
        : { name: FUENTE, size: 10, color: { argb: COLOR.slate900 } };
      if (esTotal) {
        celda.fill = relleno(COLOR.indigo50);
        celda.border = { top: linea(COLOR.indigo700, 'medium') };
      } else {
        celda.border = { bottom: linea(COLOR.slate200) };
        if (alterna) celda.fill = relleno(COLOR.slate50);
      }
    }
  };

  if (!categorias.length) {
    escribir(primera, [[2, 'No se vendió nada en este periodo.', 'General', 'left']], false, false);
  }
  categorias.forEach((categoria, i) => {
    const f = primera + i;
    // La base del margen % es lo vendido con costo (como en la hoja de margen).
    const ventaConCosto = `SUMIFS(${margen('D')},${margen('B')},B${f},${margen('E')},"<>")`;
    escribir(
      f,
      [
        [2, categoria, 'General', 'left'],
        [
          4,
          { formula: `SUMIF(${productos('C')},B${f},${productos('F')})` },
          FORMATO.pesos,
          'right',
        ],
        [
          6,
          { formula: `IF($D$${filaTotal}=0,0,D${f}/$D$${filaTotal})` },
          FORMATO.porcentaje,
          'left',
        ],
        [8, { formula: `SUMIF(${margen('B')},B${f},${margen('F')})` }, FORMATO.pesos, 'right'],
        [
          9,
          { formula: `IF(${ventaConCosto}=0,0,H${f}/${ventaConCosto})` },
          FORMATO.porcentaje,
          'right',
        ],
      ],
      false,
      i % 2 === 1,
    );
  });
  if (categorias.length) barras(hoja, `F${primera}:F${filaTotal - 1}`);
  escribir(
    filaTotal,
    [
      [2, 'Total', 'General', 'left'],
      [4, { formula: `SUM(D${primera}:D${filaTotal - 1})` }, FORMATO.pesos, 'right'],
      [6, { formula: `SUM(F${primera}:F${filaTotal - 1})` }, FORMATO.porcentaje, 'left'],
      [8, { formula: `SUM(H${primera}:H${filaTotal - 1})` }, FORMATO.pesos, 'right'],
      [
        9,
        { formula: `'${HOJAS.margen}'!G${posiciones.margen.totales}` },
        FORMATO.porcentaje,
        'right',
      ],
    ],
    true,
    false,
  );
  return filaTotal;
}

/**
 * Qué trae el libro, con un enlace a cada hoja.
 * @param {Hoja} hoja
 * @param {number} filaTitulo
 */
function contenido(hoja, filaTitulo) {
  const titulo = hoja.getCell(`B${filaTitulo}`);
  titulo.value = 'Qué trae este libro';
  titulo.font = { name: FUENTE, size: 13, bold: true, color: { argb: COLOR.indigo900 } };
  hoja.getRow(filaTitulo).height = 24;
  const lista = [
    [
      HOJAS.dias,
      'Ventas brutas, devoluciones, netas, base, impuesto y ticket promedio de cada día.',
    ],
    [HOJAS.productos, 'Del más vendido al menos vendido, con su participación y su clase ABC.'],
    [HOJAS.margen, 'Cuánto deja cada producto: venta sin impuesto, costo y margen.'],
    [HOJAS.cierres, 'El arqueo de cada caja y cada cajero: faltantes y sobrantes.'],
    [
      HOJAS.pagos,
      'Efectivo, tarjeta, transferencia y puntos de cada día, para cuadrar con el banco.',
    ],
    [HOJAS.movimientos, 'Devoluciones, cambios, anulaciones y mermas, con quién las autorizó.'],
  ];
  lista.forEach(([nombre, texto], i) => {
    const f = filaTitulo + 1 + i;
    hoja.getRow(f).height = 20;
    hoja.mergeCells(f, 2, f, 3);
    hoja.mergeCells(f, 4, f, 9);
    const enlace = hoja.getCell(f, 2);
    enlace.value = { text: nombre, hyperlink: `#'${nombre}'!A1` };
    enlace.font = {
      name: FUENTE,
      size: 10,
      bold: true,
      color: { argb: COLOR.indigo700 },
      underline: true,
    };
    enlace.alignment = { vertical: 'middle', indent: 1 };
    const descripcion = hoja.getCell(f, 4);
    descripcion.value = texto;
    descripcion.font = { name: FUENTE, size: 10, color: { argb: COLOR.slate600 } };
    descripcion.alignment = { vertical: 'middle' };
    for (let c = 2; c <= 9; c++) hoja.getCell(f, c).border = { bottom: linea(COLOR.slate200) };
  });
  hoja.pageSetup.printArea = `A1:J${filaTitulo + lista.length + 1}`;
}
