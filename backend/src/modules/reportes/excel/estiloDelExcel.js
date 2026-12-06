// @ts-check
// El diseño del informe en Excel (el de la muestra que aprobó el usuario): colores de la app,
// formatos de pesos y fechas en español, y las piezas con que se arma cada hoja (encabezado,
// tabla con filtros y totales, barras de datos y resaltados).
//
// Todo lo que se ve se puede hacer con ExcelJS: no hay gráficas nativas de Excel (ExcelJS no
// las crea); en su lugar van barras de datos dentro de las celdas y colores según el valor.

/** @typedef {import('exceljs').Workbook} Libro */
/** @typedef {import('exceljs').Worksheet} Hoja */
/** @typedef {import('exceljs').CellValue} ValorDeCelda */

/** Colores de la app (Tailwind): índigo de la marca, grises slate y los de estado. */
export const COLOR = Object.freeze({
  indigo900: 'FF312E81',
  indigo700: 'FF4338CA',
  indigo500: 'FF6366F1',
  indigo200: 'FFC7D2FE',
  indigo100: 'FFE0E7FF',
  indigo50: 'FFEEF2FF',
  slate900: 'FF0F172A',
  slate600: 'FF475569',
  slate500: 'FF64748B',
  slate200: 'FFE2E8F0',
  slate50: 'FFF8FAFC',
  blanco: 'FFFFFFFF',
  verde700: 'FF15803D',
  verde50: 'FFF0FDF4',
  ambar700: 'FFB45309',
  ambar50: 'FFFFFBEB',
  rosa700: 'FFBE123C',
  rosa50: 'FFFFF1F2',
});

export const FUENTE = 'Arial';

/**
 * Formatos de número. Los separadores los pone Excel según el idioma del computador (en
 * Colombia: $ 1.253.000). [$-240A] es español de Colombia: días y "a. m." en español.
 */
export const FORMATO = Object.freeze({
  pesos: '"$ "#,##0;[Red]-"$ "#,##0;"–"',
  entero: '#,##0;-#,##0;"–"',
  porcentaje: '0.0%;[Red]-0.0%;"–"',
  fecha: 'dd/mm/yyyy',
  diaSemana: '[$-240A]dddd',
  fechaHora: '[$-240A]ddd dd/mm/yyyy h:mm AM/PM',
});

/** Formato de la cantidad vendida según la unidad del producto. */
const FORMATO_CANTIDAD = Object.freeze({
  unidad: '#,##0" und"',
  kilogramo: '#,##0.00" kg"',
  gramo: '#,##0" g"',
  libra: '#,##0.00" lb"',
  litro: '#,##0.00" L"',
});

/**
 * @param {string} unidad
 */
export function formatoDeCantidad(unidad) {
  return FORMATO_CANTIDAD[/** @type {keyof typeof FORMATO_CANTIDAD} */ (unidad)] ?? '#,##0.###';
}

/**
 * Relleno sólido de una celda.
 * @param {string} argb
 * @returns {import('exceljs').Fill}
 */
export function relleno(argb) {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

/**
 * Un borde.
 * @param {string} argb
 * @param {import('exceljs').BorderStyle} [estilo]
 * @returns {Partial<import('exceljs').Border>}
 */
export function linea(argb, estilo = 'thin') {
  return { style: estilo, color: { argb } };
}

/**
 * La letra de una columna: 1 → A, 27 → AA.
 * @param {number} numero
 */
export function letra(numero) {
  let texto = '';
  for (let n = numero; n > 0; n = Math.floor((n - 1) / 26)) {
    texto = String.fromCharCode(65 + ((n - 1) % 26)) + texto;
  }
  return texto;
}

/**
 * Una hoja con el formato común: sin cuadrícula, encabezado fijo al bajar, carta ajustada al
 * ancho de la página y pie con el negocio, el producto (`libro.creator`, que se fija antes de
 * crear las hojas: SuperZenda o Zenda) y el número de página.
 * @param {Libro} libro
 * @param {string} nombre
 * @param {{ negocio: string, filaEncabezado?: number, vertical?: boolean, color?: string }} opciones
 */
export function hojaNueva(libro, nombre, { negocio, filaEncabezado = 5, vertical = false, color }) {
  return libro.addWorksheet(nombre, {
    properties: { tabColor: { argb: color ?? COLOR.indigo500 } },
    views: [
      filaEncabezado > 0
        ? { state: 'frozen', ySplit: filaEncabezado, showGridLines: false }
        : { showGridLines: false },
    ],
    pageSetup: {
      paperSize: 1, // carta
      orientation: vertical ? 'portrait' : 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 },
    },
    headerFooter: {
      // Los "&" del nombre del negocio se doblan: en el pie, "&" es un código de Excel.
      // El producto es el creador del libro: SuperZenda o Zenda.
      oddFooter: `&L&"Arial"&8${negocio.replaceAll('&', '&&')} · Informe hecho con ${libro.creator}&R&"Arial"&8Página &P de &N`,
    },
  });
}

/**
 * Arriba de cada hoja: el título, el negocio y el periodo, qué muestra y un enlace al resumen.
 * @param {Hoja} hoja
 * @param {{ titulo: string, subtitulo: string, descripcion: string, columnas: number }} textos
 */
export function encabezadoDeHoja(hoja, { titulo, subtitulo, descripcion, columnas }) {
  const celdaTitulo = hoja.getCell('A1');
  celdaTitulo.value = titulo;
  celdaTitulo.font = { name: FUENTE, size: 16, bold: true, color: { argb: COLOR.indigo900 } };
  hoja.getRow(1).height = 26;
  const celdaSubtitulo = hoja.getCell('A2');
  celdaSubtitulo.value = subtitulo;
  celdaSubtitulo.font = { name: FUENTE, size: 10, color: { argb: COLOR.slate500 } };
  hoja.mergeCells(3, 1, 3, columnas);
  const celdaDescripcion = hoja.getCell('A3');
  celdaDescripcion.value = descripcion;
  celdaDescripcion.font = { name: FUENTE, size: 10, color: { argb: COLOR.slate600 } };
  celdaDescripcion.alignment = { wrapText: true, vertical: 'top' };
  hoja.getRow(3).height = 30;
  const volver = hoja.getCell(1, columnas);
  volver.value = { text: '← Volver al resumen', hyperlink: "#'Resumen'!A1" };
  volver.font = { name: FUENTE, size: 10, color: { argb: COLOR.indigo700 }, underline: true };
  volver.alignment = { horizontal: 'right', vertical: 'middle' };
}

/**
 * @typedef {object} Columna
 * @property {string} titulo
 * @property {number} ancho
 * @property {string} [formato]
 * @property {'left' | 'center' | 'right'} [alinear]
 */

/**
 * Una tabla: encabezado índigo, filas alternadas, formatos por columna, fila de totales y
 * filtros. Si no hay filas, deja una que lo dice (las fórmulas de los totales dan cero).
 * @param {Hoja} hoja
 * @param {object} opciones
 * @param {Columna[]} opciones.columnas
 * @param {number} opciones.filas Cuántas filas de datos.
 * @param {(fila: number, indice: number) => ValorDeCelda[]} opciones.valores Lo de cada fila.
 * @param {(primera: number, ultima: number) => ValorDeCelda[]} [opciones.totales]
 * @param {(indice: number, columna: number) => string | undefined} [opciones.formatoPorFila]
 * @param {string} [opciones.vacia] Lo que dice si no hay filas.
 * @param {number} [opciones.filaEncabezado]
 * @returns {{ primera: number, ultima: number, totales: number }} Las filas de los datos y la
 *   de los totales.
 */
export function tabla(
  hoja,
  {
    columnas,
    filas,
    valores,
    totales,
    formatoPorFila,
    vacia = 'Nada en este periodo.',
    filaEncabezado = 5,
  },
) {
  const alineacion = (/** @type {Columna} */ columna) => ({
    vertical: /** @type {const} */ ('middle'),
    horizontal: columna.alinear ?? 'left',
    indent: columna.alinear === 'right' ? 0 : 1,
  });
  columnas.forEach((columna, indice) => {
    hoja.getColumn(indice + 1).width = columna.ancho;
  });

  // 1. El encabezado.
  const encabezado = hoja.getRow(filaEncabezado);
  encabezado.height = 30;
  columnas.forEach((columna, indice) => {
    const celda = encabezado.getCell(indice + 1);
    celda.value = columna.titulo;
    celda.font = { name: FUENTE, size: 10, bold: true, color: { argb: COLOR.blanco } };
    celda.fill = relleno(COLOR.indigo700);
    celda.alignment = { ...alineacion(columna), wrapText: true };
  });

  // 2. Las filas (o una que dice que no hay nada).
  const primera = filaEncabezado + 1;
  const ultima = filaEncabezado + Math.max(filas, 1);
  if (filas === 0) {
    hoja.mergeCells(primera, 1, primera, columnas.length);
    const celda = hoja.getCell(primera, 1);
    celda.value = vacia;
    celda.font = { name: FUENTE, size: 10, italic: true, color: { argb: COLOR.slate500 } };
    celda.alignment = { vertical: 'middle', indent: 1 };
    hoja.getRow(primera).height = 22;
  }
  for (let indice = 0; indice < filas; indice++) {
    const numeroFila = primera + indice;
    const fila = hoja.getRow(numeroFila);
    fila.height = 19;
    valores(numeroFila, indice).forEach((valor, c) => {
      const celda = fila.getCell(c + 1);
      celda.value = valor;
      celda.font = { name: FUENTE, size: 10, color: { argb: COLOR.slate900 } };
      celda.numFmt = formatoPorFila?.(indice, c) ?? columnas[c].formato ?? 'General';
      celda.alignment = alineacion(columnas[c]);
      celda.border = { bottom: linea(COLOR.slate200) };
      if (indice % 2 === 1) celda.fill = relleno(COLOR.slate50);
    });
  }

  // 3. Los totales, con fórmulas: si el dueño cambia una cifra, se recalculan.
  if (totales) {
    const fila = hoja.getRow(ultima + 1);
    fila.height = 22;
    totales(primera, ultima).forEach((valor, c) => {
      const celda = fila.getCell(c + 1);
      celda.value = valor;
      celda.font = { name: FUENTE, size: 10, bold: true, color: { argb: COLOR.indigo900 } };
      celda.numFmt = columnas[c].formato ?? 'General';
      celda.fill = relleno(COLOR.indigo50);
      celda.alignment = alineacion(columnas[c]);
      celda.border = { top: linea(COLOR.indigo700, 'medium') };
    });
  }

  // 4. Filtros en el encabezado y el encabezado repetido en cada página impresa.
  hoja.autoFilter = {
    from: { row: filaEncabezado, column: 1 },
    to: { row: ultima, column: columnas.length },
  };
  hoja.pageSetup.printTitlesRow = `${filaEncabezado}:${filaEncabezado}`;
  return { primera, ultima, totales: ultima + 1 };
}

/**
 * Barras de datos índigo dentro de las celdas (desde cero hasta el mayor).
 * @param {Hoja} hoja
 * @param {string} rango Por ejemplo "F6:F36".
 */
export function barras(hoja, rango) {
  hoja.addConditionalFormatting({
    ref: rango,
    rules: [
      /** @type {any} */ ({
        type: 'dataBar',
        gradient: false,
        minLength: 0,
        maxLength: 100,
        cfvo: [{ type: 'num', value: 0 }, { type: 'max' }],
        color: { argb: COLOR.indigo200 },
      }),
    ],
  });
}

/**
 * Resalta las celdas de un rango cuando se cumple una fórmula (por ejemplo, un faltante).
 * @param {Hoja} hoja
 * @param {string} rango
 * @param {string} formula Relativa a la primera fila del rango.
 * @param {string} fondo
 * @param {string} texto
 */
export function resaltar(hoja, rango, formula, fondo, texto) {
  hoja.addConditionalFormatting({
    ref: rango,
    rules: [
      /** @type {any} */ ({
        type: 'expression',
        formulae: [formula],
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: fondo } },
          font: { color: { argb: texto }, bold: true },
        },
      }),
    ],
  });
}
