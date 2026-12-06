// @ts-check
// Las piezas de la hoja "Resumen" que comparten los informes en Excel de SuperZenda y de Zenda:
// la franja índigo de arriba, las tarjetas con las cifras, una tabla de pocas filas (ventas por
// categoría) y el contenido del libro con un enlace a cada hoja.
//
// El resumen ocupa las columnas B a I (A y J son márgenes angostos). Las tarjetas y las columnas
// de las tablas usan pares de celdas combinadas, para que todo quede alineado.
import { COLOR, FUENTE, barras, letra, linea, relleno } from './estiloDelExcel.js';

/** @typedef {import('./estiloDelExcel.js').Hoja} Hoja */
/** @typedef {import('exceljs').CellValue} ValorDeCelda */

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
 * El nombre del archivo: informe-2026-10-01-a-2026-10-31.xlsx (o de un solo día).
 * @param {{ desde: string, hasta: string }} rango
 */
export function nombreDelInforme({ desde, hasta }) {
  return desde === hasta ? `informe-${desde}.xlsx` : `informe-${desde}-a-${hasta}.xlsx`;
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
 * Los anchos de las columnas del resumen y la franja índigo de arriba (filas 1 a 5): el título,
 * el negocio y el periodo con quién lo generó y cuándo.
 * @param {Hoja} hoja
 * @param {object} datos
 * @param {{ nombre: string, nit: string, ciudad: string | null }} datos.negocio
 * @param {string} datos.periodo
 * @param {string} datos.generadoPor
 * @param {Date} datos.generadoEn
 */
export function franjaDelResumen(hoja, { negocio, periodo, generadoPor, generadoEn }) {
  hoja.getColumn(1).width = 2;
  for (let c = 2; c <= 9; c++) hoja.getColumn(c).width = 17;
  hoja.getColumn(10).width = 2;

  const delNegocio = [negocio.nombre, `NIT ${negocio.nit}`, negocio.ciudad]
    .filter(Boolean)
    .join(' · ');
  const generado = `Generado${generadoPor ? ` por ${generadoPor}` : ''} el ${textoDelMomento(generadoEn)}`;
  /** @type {[string, number, boolean, string, number][]} */
  const franja = [
    ['Informe de ventas', 22, true, COLOR.blanco, 34],
    [delNegocio, 11, true, COLOR.indigo100, 20],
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
}

/**
 * Una tarjeta del resumen. El detalle suele ser una fórmula con un formato que lleva el texto
 * (por ejemplo '[=1]0" venta anulada";0" ventas anuladas"'), para no depender del idioma de
 * Excel (TEXTO() sí depende). "[=1]" elige el singular cuando la cifra es 1.
 * @typedef {object} Tarjeta
 * @property {string} titulo
 * @property {ValorDeCelda} valor
 * @property {string} formato
 * @property {ValorDeCelda} detalle
 * @property {string} [formatoDetalle]
 */

/**
 * Las tarjetas en filas de cuatro (desde la fila 7): título, cifra y detalle. Con ocho tarjetas
 * ocupan las filas 7 a 13.
 * @param {Hoja} hoja
 * @param {Tarjeta[]} lista
 */
export function dibujarTarjetas(hoja, lista) {
  lista.forEach(({ titulo, valor, formato, detalle, formatoDetalle = 'General' }, i) => {
    const f = 7 + Math.floor(i / 4) * 4;
    const c = 2 + (i % 4) * 2;
    /** @type {[ValorDeCelda, Partial<import('exceljs').Font>, string, number][]} */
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
 * Una columna de una tabla del resumen: [título, primera columna, última columna, alineación].
 * Si la primera y la última son distintas, sus celdas se combinan en cada fila.
 * @typedef {[string, number, number, 'left' | 'right']} ColumnaDelResumen
 */

/**
 * Lo de una celda de una fila: [columna, valor, formato].
 * @typedef {[number, ValorDeCelda, string]} CeldaDelResumen
 */

/**
 * Una tabla del resumen con título, encabezado índigo, filas alternadas y fila de totales.
 * @param {Hoja} hoja
 * @param {object} opciones
 * @param {number} opciones.filaTitulo
 * @param {string} opciones.titulo
 * @param {ColumnaDelResumen[]} opciones.columnas
 * @param {number} opciones.filas Cuántas filas de datos.
 * @param {(fila: number, indice: number, filaTotal: number) => CeldaDelResumen[]} opciones.valores
 * @param {(primera: number, ultima: number) => CeldaDelResumen[]} opciones.totales
 * @param {string} opciones.vacia Lo que dice si no hay filas.
 * @param {number} [opciones.columnaConBarras] Columna con barras de datos (la de participación).
 * @returns {number} La fila de los totales.
 */
export function tablaDelResumen(
  hoja,
  { filaTitulo, titulo, columnas, filas, valores, totales, vacia, columnaConBarras },
) {
  const celdaTitulo = hoja.getCell(`B${filaTitulo}`);
  celdaTitulo.value = titulo;
  celdaTitulo.font = { name: FUENTE, size: 13, bold: true, color: { argb: COLOR.indigo900 } };
  hoja.getRow(filaTitulo).height = 24;

  const alineacion = (/** @type {'left' | 'right'} */ alinear) => ({
    vertical: /** @type {const} */ ('middle'),
    horizontal: alinear,
    indent: alinear === 'left' ? 1 : 0,
  });

  // 1. El encabezado.
  const encabezado = filaTitulo + 1;
  for (const [texto, desde, hasta, alinear] of columnas) {
    if (hasta > desde) hoja.mergeCells(encabezado, desde, encabezado, hasta);
    const celda = hoja.getCell(encabezado, desde);
    celda.value = texto;
    celda.font = { name: FUENTE, size: 10, bold: true, color: { argb: COLOR.blanco } };
    celda.alignment = alineacion(alinear);
    for (let c = desde; c <= hasta; c++)
      hoja.getCell(encabezado, c).fill = relleno(COLOR.indigo700);
  }
  hoja.getRow(encabezado).height = 24;

  const primera = encabezado + 1;
  const filaTotal = primera + Math.max(filas, 1);

  /**
   * Escribe una fila: combina las celdas de cada columna y le da el estilo de dato o de total.
   * @param {number} f
   * @param {CeldaDelResumen[]} celdas
   * @param {boolean} esTotal
   * @param {boolean} alterna
   */
  const escribir = (f, celdas, esTotal, alterna) => {
    hoja.getRow(f).height = esTotal ? 22 : 20;
    for (const [, desde, hasta] of columnas) {
      if (hasta > desde) hoja.mergeCells(f, desde, f, hasta);
    }
    for (const [c, valor, numFmt] of celdas) {
      const columna = columnas.find(([, desde]) => desde === c);
      const celda = hoja.getCell(f, c);
      celda.value = valor;
      celda.numFmt = numFmt;
      celda.alignment = alineacion(columna?.[3] ?? 'left');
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

  // 2. Las filas (o una que dice que no hay nada) y 3. los totales.
  if (filas === 0) escribir(primera, [[2, vacia, 'General']], false, false);
  for (let i = 0; i < filas; i++) {
    escribir(primera + i, valores(primera + i, i, filaTotal), false, i % 2 === 1);
  }
  if (filas > 0 && columnaConBarras) {
    const columna = letra(columnaConBarras);
    barras(hoja, `${columna}${primera}:${columna}${filaTotal - 1}`);
  }
  escribir(filaTotal, totales(primera, filaTotal - 1), true, false);
  return filaTotal;
}

/**
 * Las categorías de los productos vendidos, de la que más vendió a la que menos.
 * @param {{ categoria: string, total: string }[]} productos
 */
export function categoriasDeMayorAMenor(productos) {
  const totalPorCategoria = new Map();
  for (const producto of productos) {
    totalPorCategoria.set(
      producto.categoria,
      (totalPorCategoria.get(producto.categoria) ?? 0) + Number(producto.total),
    );
  }
  return [...totalPorCategoria.entries()].sort((a, b) => b[1] - a[1]).map(([nombre]) => nombre);
}

/**
 * Qué trae el libro, con un enlace a cada hoja. También fija el área de impresión del resumen.
 * @param {Hoja} hoja
 * @param {number} filaTitulo
 * @param {[string, string][]} lista [nombre de la hoja, qué trae].
 */
export function contenidoDelLibro(hoja, filaTitulo, lista) {
  const titulo = hoja.getCell(`B${filaTitulo}`);
  titulo.value = 'Qué trae este libro';
  titulo.font = { name: FUENTE, size: 13, bold: true, color: { argb: COLOR.indigo900 } };
  hoja.getRow(filaTitulo).height = 24;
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
