// @ts-check
// Las hojas de detalle del informe en Excel: ventas por día, productos, margen, cierres de caja,
// medios de pago, y devoluciones y mermas. Cada una devuelve dónde quedaron sus totales, para
// que el resumen los lea con fórmulas.
import { aDecimal } from '../../../lib/dinero.js';
import {
  COLOR,
  FORMATO,
  FUENTE,
  barras,
  encabezadoDeHoja,
  formatoDeCantidad,
  hojaNueva,
  letra,
  linea,
  resaltar,
  tabla,
} from './estiloDelExcel.js';

/** @typedef {import('./estiloDelExcel.js').Libro} Libro */
/** @typedef {Awaited<ReturnType<typeof import('./datosDelInforme.js').obtenerDatosDelInforme>>} Datos */
/** @typedef {{ negocio: string, subtitulo: string }} Textos Lo que repite cada hoja arriba. */

/** Nombres de las hojas (el resumen los usa en sus fórmulas y enlaces). */
export const HOJAS = Object.freeze({
  resumen: 'Resumen',
  dias: 'Ventas por día',
  productos: 'Productos',
  margen: 'Margen',
  cierres: 'Cierres de caja',
  pagos: 'Medios de pago',
  movimientos: 'Devoluciones y mermas',
});

/**
 * Ventas por día: brutas, devoluciones, netas, base, impuesto y ticket promedio.
 * @param {Libro} libro
 * @param {Datos} datos
 * @param {Textos} textos
 */
export function hojaVentasPorDia(libro, datos, textos) {
  const hoja = hojaNueva(libro, HOJAS.dias, { negocio: textos.negocio, vertical: true });
  encabezadoDeHoja(hoja, {
    titulo: 'Ventas por día',
    subtitulo: textos.subtitulo,
    descripcion:
      'Las ventas netas ya restan las devoluciones, en el día en que se hicieron. La base y el impuesto son de las ventas netas. El mejor día está resaltado en verde.',
    columnas: 9,
  });
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Fecha', ancho: 13, formato: FORMATO.fecha },
      { titulo: 'Día', ancho: 13, formato: FORMATO.diaSemana },
      { titulo: 'Número de ventas', ancho: 12, formato: FORMATO.entero, alinear: 'right' },
      { titulo: 'Ventas brutas', ancho: 17, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Devoluciones', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Ventas netas', ancho: 19, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Base sin impuesto', ancho: 17, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Impuesto', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Ticket promedio', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
    ],
    filas: datos.dias.length,
    valores: (f, i) => {
      const dia = datos.dias[i];
      return [
        dia.fecha,
        { formula: `A${f}` },
        dia.ventas,
        dia.brutas,
        dia.devoluciones,
        { formula: `D${f}-E${f}` },
        dia.base,
        dia.impuesto,
        { formula: `IF(C${f}=0,0,D${f}/C${f})` },
      ];
    },
    totales: (p, u) => [
      'Total',
      '',
      { formula: `SUM(C${p}:C${u})` },
      { formula: `SUM(D${p}:D${u})` },
      { formula: `SUM(E${p}:E${u})` },
      { formula: `SUM(F${p}:F${u})` },
      { formula: `SUM(G${p}:G${u})` },
      { formula: `SUM(H${p}:H${u})` },
      { formula: `IF(C${u + 1}=0,0,D${u + 1}/C${u + 1})` },
    ],
  });
  const { primera: p, ultima: u } = posicion;
  barras(hoja, `F${p}:F${u}`);
  hoja.addConditionalFormatting({
    ref: `A${p}:I${u}`,
    rules: [
      /** @type {any} */ ({
        type: 'expression',
        formulae: [`AND($F${p}>0,$F${p}=MAX($F$${p}:$F$${u}))`],
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: COLOR.verde50 } },
          font: { color: { argb: COLOR.verde700 }, bold: true },
        },
      }),
    ],
  });
  return { ...posicion, dias: datos.dias.length };
}

/**
 * Productos del más vendido al menos vendido, con su clase ABC.
 * @param {Libro} libro
 * @param {Datos} datos
 * @param {Textos} textos
 */
export function hojaProductos(libro, datos, textos) {
  const productos = datos.productos;
  const hoja = hojaNueva(libro, HOJAS.productos, { negocio: textos.negocio, vertical: true });
  encabezadoDeHoja(hoja, {
    titulo: 'Productos más vendidos',
    subtitulo: textos.subtitulo,
    descripcion:
      'Del que más vendió al que menos, con lo devuelto ya restado. Clase A: los productos que juntos hacen el 80 % de las ventas (que nunca falten). Clase B: el siguiente 15 %. Clase C: el resto.',
    columnas: 9,
  });
  // La fila de los totales: la participación de cada producto se calcula contra ella.
  const filaTotal = 6 + Math.max(productos.length, 1);
  const total = `$F$${filaTotal}`;
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Código', ancho: 17 },
      { titulo: 'Producto', ancho: 30 },
      { titulo: 'Categoría', ancho: 20 },
      { titulo: 'Unidad', ancho: 10, alinear: 'center' },
      { titulo: 'Cantidad', ancho: 13, alinear: 'right' },
      { titulo: 'Ventas netas', ancho: 19, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Participación', ancho: 13, formato: FORMATO.porcentaje, alinear: 'right' },
      { titulo: 'Acumulado', ancho: 12, formato: FORMATO.porcentaje, alinear: 'right' },
      { titulo: 'Clase', ancho: 9, alinear: 'center' },
    ],
    filas: productos.length,
    vacia: 'No se vendió ningún producto en este periodo.',
    formatoPorFila: (i, c) => (c === 4 ? formatoDeCantidad(productos[i].unidad) : undefined),
    valores: (f, i) => {
      const producto = productos[i];
      return [
        producto.codigo,
        producto.producto,
        producto.categoria,
        NOMBRE_UNIDAD[/** @type {keyof typeof NOMBRE_UNIDAD} */ (producto.unidad)] ??
          producto.unidad,
        aDecimal(producto.cantidad).toNumber(),
        aDecimal(producto.total).toNumber(),
        { formula: `IF(${total}=0,0,F${f}/${total})` },
        { formula: i === 0 ? `G${f}` : `H${f - 1}+G${f}` },
        { formula: `IF(H${f}<=0.8,"A",IF(H${f}<=0.95,"B","C"))` },
      ];
    },
    totales: (p, u) => [
      'Total',
      '',
      '',
      '',
      '',
      { formula: `SUM(F${p}:F${u})` },
      { formula: `SUM(G${p}:G${u})` },
      '',
      '',
    ],
  });
  if (productos.length) {
    const { primera: p, ultima: u } = posicion;
    barras(hoja, `F${p}:F${u}`);
    resaltar(hoja, `I${p}:I${u}`, `$I${p}="A"`, COLOR.verde50, COLOR.verde700);
    resaltar(hoja, `I${p}:I${u}`, `$I${p}="B"`, COLOR.ambar50, COLOR.ambar700);
  }
  return posicion;
}

/** Cómo se dice cada unidad en la columna Unidad. */
const NOMBRE_UNIDAD = Object.freeze({
  unidad: 'und',
  kilogramo: 'kg',
  gramo: 'g',
  libra: 'lb',
  litro: 'L',
});

/**
 * Margen por producto: venta sin impuesto, costo y margen.
 * @param {Libro} libro
 * @param {Datos} datos
 * @param {Textos} textos
 */
export function hojaMargen(libro, datos, textos) {
  const productos = datos.margen.productos;
  const hoja = hojaNueva(libro, HOJAS.margen, { negocio: textos.negocio, vertical: true });
  encabezadoDeHoja(hoja, {
    titulo: 'Margen por producto',
    subtitulo: textos.subtitulo,
    descripcion:
      'La venta es sin impuestos (el impuesto es de la DIAN, no del negocio) y ya resta lo devuelto. En rojo, los que se venden por debajo del costo; en amarillo, los que dejan menos del 10 %. Los productos sin costo no entran en el margen.',
    columnas: 7,
  });
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Producto', ancho: 30 },
      { titulo: 'Categoría', ancho: 20 },
      { titulo: 'Cantidad', ancho: 13, alinear: 'right' },
      { titulo: 'Venta sin impuesto', ancho: 19, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Costo', ancho: 17, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Margen', ancho: 17, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Margen %', ancho: 12, formato: FORMATO.porcentaje, alinear: 'right' },
    ],
    filas: productos.length,
    vacia: 'No se vendió ningún producto en este periodo.',
    formatoPorFila: (i, c) => (c === 2 ? formatoDeCantidad(productos[i].unidad) : undefined),
    valores: (f, i) => {
      const producto = productos[i];
      // Con costo, la venta es la que tenía costo (margen + costo): así Margen = Venta − Costo.
      const venta =
        producto.costo === null
          ? aDecimal(producto.ventas)
          : aDecimal(producto.margen ?? 0).plus(aDecimal(producto.costo));
      return [
        producto.incompleto ? `${producto.producto} *` : producto.producto,
        producto.categoria,
        aDecimal(producto.cantidad).toNumber(),
        venta.toNumber(),
        producto.costo === null ? null : aDecimal(producto.costo).toNumber(),
        { formula: `IF(E${f}="","Sin costo",D${f}-E${f})` },
        { formula: `IF(E${f}="","",IF(D${f}=0,0,F${f}/D${f}))` },
      ];
    },
    totales: (p, u) => [
      'Total',
      '',
      '',
      { formula: `SUM(D${p}:D${u})` },
      { formula: `SUM(E${p}:E${u})` },
      { formula: `SUM(F${p}:F${u})` },
      {
        formula: `IF(SUMIF(E${p}:E${u},"<>",D${p}:D${u})=0,0,F${u + 1}/SUMIF(E${p}:E${u},"<>",D${p}:D${u}))`,
      },
    ],
  });
  const { primera: p, ultima: u } = posicion;
  if (productos.length) {
    const rango = `A${p}:G${u}`;
    resaltar(hoja, rango, `AND(ISNUMBER($G${p}),$G${p}<0)`, COLOR.rosa50, COLOR.rosa700);
    resaltar(hoja, rango, `AND(ISNUMBER($G${p}),$G${p}<0.1)`, COLOR.ambar50, COLOR.ambar700);
    resaltar(hoja, rango, `$E${p}=""`, COLOR.slate50, COLOR.slate500);
  }
  // Lo vendido sin costo no entra en el margen: se dice cuánto fue.
  const sinCosto = aDecimal(datos.margen.sinCosto.ventas);
  if (sinCosto.greaterThan(0)) {
    const nota = hoja.getCell(`A${u + 3}`);
    const conAsterisco = productos.some((producto) => producto.incompleto);
    nota.value =
      `Lo vendido sin costo no entra en el margen: ${formatearPesos(sinCosto)} sin impuesto.` +
      (conAsterisco ? ' * Parte de lo vendido de ese producto no tenía costo.' : '');
    nota.font = { name: FUENTE, size: 9, italic: true, color: { argb: COLOR.slate600 } };
  }
  return posicion;
}

/**
 * Pesos como texto para una nota: 1253000 → "$ 1.253.000".
 * @param {import('decimal.js').Decimal} valor
 */
function formatearPesos(valor) {
  return `$ ${valor.toDecimalPlaces(0).toNumber().toLocaleString('es-CO')}`;
}

/**
 * Cierres de caja: el arqueo de cada turno que cerró en el periodo.
 * @param {Libro} libro
 * @param {Datos} datos
 * @param {Textos} textos
 */
export function hojaCierres(libro, datos, textos) {
  const cierres = datos.cierres;
  const hoja = hojaNueva(libro, HOJAS.cierres, { negocio: textos.negocio });
  encabezadoDeHoja(hoja, {
    titulo: 'Cierres de caja',
    subtitulo: textos.subtitulo,
    descripcion:
      'El arqueo de cada caja al cerrar el turno. Debería haber = base + efectivo cobrado − retiros y egresos − devoluciones en efectivo. Diferencia = contado − lo que debería haber: en rojo los faltantes y en amarillo los sobrantes. Vendido ya resta lo devuelto.',
    columnas: 12,
  });
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Cerró', ancho: 22, formato: FORMATO.fechaHora },
      { titulo: 'Caja', ancho: 10 },
      { titulo: 'Cajero', ancho: 20 },
      { titulo: 'Base', ancho: 13, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Vendido', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Efectivo cobrado', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Retiros y egresos', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Devoluciones', ancho: 13, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Debería haber', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Contado', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Diferencia', ancho: 13, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Resultado', ancho: 12, alinear: 'center' },
    ],
    filas: cierres.length,
    vacia: 'Ninguna caja cerró en este periodo.',
    valores: (f, i) => {
      const cierre = cierres[i];
      return [
        cierre.cerradoEn,
        cierre.caja,
        cierre.cajero,
        cierre.base,
        cierre.vendido,
        cierre.efectivo,
        cierre.retirosYEgresos,
        cierre.devoluciones,
        { formula: `D${f}+F${f}-G${f}-H${f}` },
        cierre.contado,
        { formula: `J${f}-I${f}` },
        { formula: `IF(K${f}=0,"Cuadró",IF(K${f}<0,"Faltante","Sobrante"))` },
      ];
    },
    totales: (p, u) => [
      'Total',
      '',
      '',
      '',
      ...['E', 'F', 'G', 'H', 'I', 'J', 'K'].map((l) => ({ formula: `SUM(${l}${p}:${l}${u})` })),
      '',
    ],
  });
  if (cierres.length) {
    const { primera: p, ultima: u } = posicion;
    resaltar(hoja, `K${p}:L${u}`, `$L${p}="Faltante"`, COLOR.rosa50, COLOR.rosa700);
    resaltar(hoja, `K${p}:L${u}`, `$L${p}="Sobrante"`, COLOR.ambar50, COLOR.ambar700);
    resaltar(hoja, `L${p}:L${u}`, `$L${p}="Cuadró"`, COLOR.verde50, COLOR.verde700);
  }
  return posicion;
}

/** Los medios de pago, en el orden de la app. */
const MEDIOS = Object.freeze([
  ['efectivo', 'Efectivo'],
  ['tarjeta', 'Tarjeta'],
  ['transferencia', 'Transferencia'],
  ['otro', 'Otro'],
  ['puntos', 'Puntos'],
]);

/**
 * Medios de pago por día, para cuadrar con el datáfono y el banco.
 * @param {Libro} libro
 * @param {Datos} datos
 * @param {Textos} textos
 */
export function hojaMediosDePago(libro, datos, textos) {
  // "Otro" solo aparece si se usó en el periodo.
  const medios = MEDIOS.filter(
    ([clave]) =>
      clave !== 'otro' || datos.dias.some((dia) => dia.pagos[/** @type {'otro'} */ (clave)] !== 0),
  );
  const n = medios.length;
  const columnas = n + 4;
  const hoja = hojaNueva(libro, HOJAS.pagos, { negocio: textos.negocio, vertical: true });
  encabezadoDeHoja(hoja, {
    titulo: 'Medios de pago por día',
    subtitulo: textos.subtitulo,
    descripcion:
      'Lo cobrado con cada medio de pago, para cuadrar con el datáfono y el banco. Las devoluciones salen del efectivo (y lo pagado con puntos, de los puntos): el total neto es igual a las ventas netas.',
    columnas,
  });
  // Columnas: Fecha, un medio por columna, Total cobrado, Devoluciones y Total neto.
  const primeraMedio = 2;
  const ultimaMedio = letra(primeraMedio + n - 1);
  const cobrado = letra(primeraMedio + n);
  const devuelto = letra(primeraMedio + n + 1);
  const neto = letra(primeraMedio + n + 2);
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Fecha', ancho: 13, formato: FORMATO.fecha },
      ...medios.map(([, titulo]) => ({
        titulo,
        ancho: 16,
        formato: FORMATO.pesos,
        alinear: /** @type {const} */ ('right'),
      })),
      { titulo: 'Total cobrado', ancho: 18, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Devoluciones', ancho: 14, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Total neto', ancho: 18, formato: FORMATO.pesos, alinear: 'right' },
    ],
    filas: datos.dias.length,
    valores: (f, i) => {
      const dia = datos.dias[i];
      return [
        dia.fecha,
        ...medios.map(([clave]) => dia.pagos[/** @type {keyof typeof dia.pagos} */ (clave)]),
        { formula: `SUM(B${f}:${ultimaMedio}${f})` },
        dia.devoluciones,
        { formula: `${cobrado}${f}-${devuelto}${f}` },
      ];
    },
    totales: (p, u) => [
      'Total',
      ...Array.from({ length: n + 3 }, (_, c) => {
        const l = letra(primeraMedio + c);
        return { formula: `SUM(${l}${p}:${l}${u})` };
      }),
    ],
  });

  // Cuánto pesa cada medio en lo cobrado, debajo de los totales.
  const filaTotales = posicion.totales;
  const fila = hoja.getRow(filaTotales + 1);
  fila.height = 20;
  fila.getCell(1).value = 'Participación';
  for (let c = primeraMedio; c <= primeraMedio + n; c++) {
    const celda = fila.getCell(c);
    celda.value = {
      formula: `IF($${cobrado}$${filaTotales}=0,0,${letra(c)}${filaTotales}/$${cobrado}$${filaTotales})`,
    };
    celda.numFmt = FORMATO.porcentaje;
    celda.alignment = { horizontal: 'right' };
  }
  fila.eachCell((celda) => {
    celda.font = { name: FUENTE, size: 10, italic: true, color: { argb: COLOR.slate600 } };
  });
  fila.getCell(1).alignment = { indent: 1 };
  return { ...posicion, neto };
}

/** Los tipos de la hoja de devoluciones y mermas, en el orden de los totales. */
export const TIPOS_DE_MOVIMIENTO = Object.freeze(['Devolución', 'Cambio', 'Anulación', 'Merma']);

/**
 * Devoluciones, cambios, anulaciones y mermas, con quién lo hizo y quién lo autorizó.
 * @param {Libro} libro
 * @param {Datos} datos
 * @param {Textos} textos
 * @returns {{ filaDeTipo: Record<string, number> }} La fila de los totales de cada tipo.
 */
export function hojaMovimientos(libro, datos, textos) {
  const movimientos = datos.movimientos;
  const hoja = hojaNueva(libro, HOJAS.movimientos, { negocio: textos.negocio });
  encabezadoDeHoja(hoja, {
    titulo: 'Devoluciones, anulaciones y mermas',
    subtitulo: textos.subtitulo,
    descripcion:
      'Todo lo que salió o se deshizo en el periodo, con quién lo hizo y quién lo autorizó. Las devoluciones se restan de las ventas; las anulaciones nunca contaron; las mermas son a costo (lo que se perdió).',
    columnas: 9,
  });
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Fecha y hora', ancho: 22, formato: FORMATO.fechaHora },
      { titulo: 'Tipo', ancho: 12, alinear: 'center' },
      { titulo: 'Número', ancho: 10 },
      { titulo: 'Recibo', ancho: 10 },
      { titulo: 'Productos', ancho: 34 },
      { titulo: 'Valor', ancho: 14, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Motivo', ancho: 40 },
      { titulo: 'Hizo', ancho: 20 },
      { titulo: 'Autorizó', ancho: 20 },
    ],
    filas: movimientos.length,
    vacia: 'No hubo devoluciones, anulaciones ni mermas en este periodo.',
    valores: (_f, i) => {
      const m = movimientos[i];
      return [
        m.fecha,
        m.tipo,
        m.numero,
        m.recibo,
        m.productos,
        m.valor,
        m.motivo,
        m.hizo,
        m.autorizo,
      ];
    },
  });
  const { primera: p, ultima: u } = posicion;
  if (movimientos.length) {
    const rango = `B${p}:B${u}`;
    resaltar(hoja, rango, `$B${p}="Anulación"`, COLOR.rosa50, COLOR.rosa700);
    resaltar(hoja, rango, `$B${p}="Merma"`, COLOR.ambar50, COLOR.ambar700);
    resaltar(
      hoja,
      rango,
      `OR($B${p}="Devolución",$B${p}="Cambio")`,
      COLOR.indigo50,
      COLOR.indigo700,
    );
  }

  // Totales por tipo, debajo de la lista (el resumen los lee).
  const filaTitulo = u + 2;
  const titulo = hoja.getCell(`A${filaTitulo}`);
  titulo.value = 'Totales por tipo';
  titulo.font = { name: FUENTE, size: 11, bold: true, color: { argb: COLOR.indigo900 } };
  const tipos = `$B$${p}:$B$${u}`;
  const valores = `$F$${p}:$F$${u}`;
  /** @type {Record<string, number>} */
  const filaDeTipo = {};
  TIPOS_DE_MOVIMIENTO.forEach((tipo, i) => {
    const f = filaTitulo + 1 + i;
    filaDeTipo[tipo] = f;
    const fila = hoja.getRow(f);
    fila.getCell(1).value = tipo;
    fila.getCell(2).value = { formula: `COUNTIF(${tipos},A${f})` };
    fila.getCell(2).numFmt = FORMATO.entero;
    fila.getCell(6).value = { formula: `SUMIF(${tipos},A${f},${valores})` };
    fila.getCell(6).numFmt = FORMATO.pesos;
    fila.eachCell((celda) => {
      celda.font = { name: FUENTE, size: 10, color: { argb: COLOR.slate900 } };
      celda.border = { bottom: linea(COLOR.slate200) };
    });
    fila.getCell(1).alignment = { indent: 1 };
    fila.getCell(2).alignment = { horizontal: 'center' };
  });
  return { filaDeTipo };
}
