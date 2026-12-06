// @ts-check
// Las hojas de detalle del informe en Excel de Zenda (restaurantes y cafeterías): ventas por
// día, platos y bebidas, opciones de los platos, meseros y propinas, domicilios, cierres de caja,
// medios de pago, y anulaciones, mermas y gastos. Tienen el mismo diseño que las de SuperZenda
// (estiloDelExcel.js) y cada una devuelve dónde quedaron sus totales, para que el resumen los lea
// con fórmulas.
import { aDecimal } from '../../../lib/dinero.js';
import {
  COLOR,
  FORMATO,
  FUENTE,
  barras,
  encabezadoDeHoja,
  hojaNueva,
  letra,
  linea,
  resaltar,
  tabla,
} from './estiloDelExcel.js';

/** @typedef {import('./estiloDelExcel.js').Libro} Libro */
/** @typedef {Awaited<ReturnType<typeof import('./datosDelRestaurante.js').obtenerDatosDelRestaurante>>} Datos */
/** @typedef {{ negocio: string, subtitulo: string }} Textos Lo que repite cada hoja arriba. */

/** Nombres de las hojas (el resumen los usa en sus fórmulas y enlaces). */
export const HOJAS = Object.freeze({
  resumen: 'Resumen',
  dias: 'Ventas por día',
  platos: 'Platos y bebidas',
  opciones: 'Opciones de los platos',
  meseros: 'Meseros y propinas',
  domicilios: 'Domicilios',
  cierres: 'Cierres de caja',
  pagos: 'Medios de pago',
  movimientos: 'Anulaciones, mermas y gastos',
});

/** Una cantidad entera sin decimales; con fracción (por ejemplo, 1,5 porciones), con dos. */
const FORMATO_CANTIDAD_CON_FRACCION = '#,##0.00';

/**
 * Ventas por día: pedidos, ventas, base, impuesto, propinas y ticket promedio.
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
      'Los pedidos cobrados de cada día (los anulados no cuentan). Las ventas traen el valor de los domicilios; las propinas van aparte porque no son ventas del negocio. El mejor día está resaltado en verde.',
    columnas: 8,
  });
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Fecha', ancho: 13, formato: FORMATO.fecha },
      { titulo: 'Día', ancho: 13, formato: FORMATO.diaSemana },
      { titulo: 'Pedidos', ancho: 11, formato: FORMATO.entero, alinear: 'right' },
      { titulo: 'Ventas', ancho: 19, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Base sin impuesto', ancho: 17, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Impuesto', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Propinas', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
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
        dia.base,
        dia.impuesto,
        dia.propinas,
        { formula: `IF(C${f}=0,0,D${f}/C${f})` },
      ];
    },
    totales: (p, u) => [
      'Total',
      '',
      ...['C', 'D', 'E', 'F', 'G'].map((l) => ({ formula: `SUM(${l}${p}:${l}${u})` })),
      { formula: `IF(C${u + 1}=0,0,D${u + 1}/C${u + 1})` },
    ],
  });
  const { primera: p, ultima: u } = posicion;
  barras(hoja, `D${p}:D${u}`);
  resaltar(
    hoja,
    `A${p}:H${u}`,
    `AND($D${p}>0,$D${p}=MAX($D$${p}:$D$${u}))`,
    COLOR.verde50,
    COLOR.verde700,
  );
  return posicion;
}

/**
 * Platos y bebidas del más vendido al menos vendido, con su clase ABC.
 * @param {Libro} libro
 * @param {Datos} datos
 * @param {Textos} textos
 */
export function hojaPlatos(libro, datos, textos) {
  const platos = datos.platos;
  const hoja = hojaNueva(libro, HOJAS.platos, { negocio: textos.negocio, vertical: true });
  encabezadoDeHoja(hoja, {
    titulo: 'Platos y bebidas más vendidos',
    subtitulo: textos.subtitulo,
    descripcion:
      'Del que más vendió al que menos. Las ventas de cada plato ya traen sus adiciones. Clase A: los que juntos hacen el 80 % de las ventas (que nunca falten). Clase B: el siguiente 15 %. Clase C: el resto.',
    columnas: 7,
  });
  // La fila de los totales: la participación de cada plato se calcula contra ella.
  const filaTotal = 6 + Math.max(platos.length, 1);
  const total = `$D$${filaTotal}`;
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Plato o bebida', ancho: 34 },
      { titulo: 'Categoría', ancho: 22 },
      { titulo: 'Cantidad', ancho: 11, formato: FORMATO.entero, alinear: 'right' },
      { titulo: 'Ventas', ancho: 19, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Participación', ancho: 13, formato: FORMATO.porcentaje, alinear: 'right' },
      { titulo: 'Acumulado', ancho: 12, formato: FORMATO.porcentaje, alinear: 'right' },
      { titulo: 'Clase', ancho: 9, alinear: 'center' },
    ],
    filas: platos.length,
    vacia: 'No se vendió ningún plato en este periodo.',
    formatoPorFila: (i, c) =>
      c === 2 && !aDecimal(platos[i].cantidad).isInteger()
        ? FORMATO_CANTIDAD_CON_FRACCION
        : undefined,
    valores: (f, i) => {
      const plato = platos[i];
      return [
        plato.producto,
        plato.categoria,
        aDecimal(plato.cantidad).toNumber(),
        aDecimal(plato.total).toNumber(),
        { formula: `IF(${total}=0,0,D${f}/${total})` },
        { formula: i === 0 ? `E${f}` : `F${f - 1}+E${f}` },
        { formula: `IF(F${f}<=0.8,"A",IF(F${f}<=0.95,"B","C"))` },
      ];
    },
    totales: (p, u) => [
      'Total',
      '',
      { formula: `SUM(C${p}:C${u})` },
      { formula: `SUM(D${p}:D${u})` },
      { formula: `SUM(E${p}:E${u})` },
      '',
      '',
    ],
  });
  if (platos.length) {
    const { primera: p, ultima: u } = posicion;
    barras(hoja, `D${p}:D${u}`);
    resaltar(hoja, `G${p}:G${u}`, `$G${p}="A"`, COLOR.verde50, COLOR.verde700);
    resaltar(hoja, `G${p}:G${u}`, `$G${p}="B"`, COLOR.ambar50, COLOR.ambar700);
  }
  return posicion;
}

/**
 * Las opciones de los platos (adiciones, término, lo que se quitó...), de la que más dejó a la
 * que menos y, entre las que no cuestan, de la más pedida a la menos.
 * @param {Libro} libro
 * @param {Datos} datos
 * @param {Textos} textos
 */
export function hojaOpciones(libro, datos, textos) {
  const opciones = datos.opciones;
  const hoja = hojaNueva(libro, HOJAS.opciones, { negocio: textos.negocio, vertical: true });
  encabezadoDeHoja(hoja, {
    titulo: 'Opciones de los platos',
    subtitulo: textos.subtitulo,
    descripcion:
      'Las adiciones, el término, el acompañamiento y lo que se quitó, con las veces que se pidieron. Lo que se cobró de más ya está en las ventas de cada plato: no se suma aparte.',
    columnas: 4,
  });
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Grupo', ancho: 26 },
      { titulo: 'Opción', ancho: 32 },
      { titulo: 'Veces', ancho: 11, formato: FORMATO.entero, alinear: 'right' },
      { titulo: 'Valor cobrado', ancho: 17, formato: FORMATO.pesos, alinear: 'right' },
    ],
    filas: opciones.length,
    vacia: 'No se pidió ninguna opción en este periodo.',
    valores: (_f, i) => {
      const opcion = opciones[i];
      return [
        opcion.grupo,
        opcion.nombre,
        aDecimal(opcion.cantidad).toNumber(),
        aDecimal(opcion.total).toNumber(),
      ];
    },
    totales: (p, u) => ['Total', '', '', { formula: `SUM(D${p}:D${u})` }],
  });
  if (opciones.length) barras(hoja, `C${posicion.primera}:C${posicion.ultima}`);
  return posicion;
}

/**
 * Lo que vendió cada persona que atendió y sus propinas.
 * @param {Libro} libro
 * @param {Datos} datos
 * @param {Textos} textos
 */
export function hojaMeseros(libro, datos, textos) {
  const meseros = datos.meseros;
  const hoja = hojaNueva(libro, HOJAS.meseros, { negocio: textos.negocio, vertical: true });
  encabezadoDeHoja(hoja, {
    titulo: 'Meseros y propinas',
    subtitulo: textos.subtitulo,
    descripcion:
      'Lo que vendió cada uno, por quien tomó el pedido (en el mostrador, quien lo registró). Las propinas son las de sus pedidos cobrados y no suman a las ventas.',
    columnas: 6,
  });
  const filaTotal = 6 + Math.max(meseros.length, 1);
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Quién atendió', ancho: 28 },
      { titulo: 'Pedidos', ancho: 11, formato: FORMATO.entero, alinear: 'right' },
      { titulo: 'Ventas', ancho: 19, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Ticket promedio', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Propinas', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Participación', ancho: 13, formato: FORMATO.porcentaje, alinear: 'right' },
    ],
    filas: meseros.length,
    vacia: 'No se cobró ningún pedido en este periodo.',
    valores: (f, i) => {
      const mesero = meseros[i];
      return [
        mesero.nombre,
        mesero.pedidos,
        mesero.ventas,
        { formula: `IF(B${f}=0,0,C${f}/B${f})` },
        mesero.propinas,
        { formula: `IF($C$${filaTotal}=0,0,C${f}/$C$${filaTotal})` },
      ];
    },
    totales: (p, u) => [
      'Total',
      { formula: `SUM(B${p}:B${u})` },
      { formula: `SUM(C${p}:C${u})` },
      { formula: `IF(B${u + 1}=0,0,C${u + 1}/B${u + 1})` },
      { formula: `SUM(E${p}:E${u})` },
      { formula: `SUM(F${p}:F${u})` },
    ],
  });
  if (meseros.length) barras(hoja, `C${posicion.primera}:C${posicion.ultima}`);
  return posicion;
}

/**
 * Los domicilios cobrados por cada domiciliario. Solo va si el negocio tiene domicilios.
 * @param {Libro} libro
 * @param {NonNullable<Datos['domicilios']>} domicilios
 * @param {Textos} textos
 */
export function hojaDomicilios(libro, domicilios, textos) {
  const hoja = hojaNueva(libro, HOJAS.domicilios, { negocio: textos.negocio, vertical: true });
  encabezadoDeHoja(hoja, {
    titulo: 'Domicilios',
    subtitulo: textos.subtitulo,
    descripcion:
      'Los domicilios cobrados en el periodo, por domiciliario. El valor de los pedidos ya trae el de los domicilios.',
    columnas: 4,
  });
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Domiciliario', ancho: 28 },
      { titulo: 'Entregas', ancho: 11, formato: FORMATO.entero, alinear: 'right' },
      { titulo: 'Valor de los pedidos', ancho: 19, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Valor de los domicilios', ancho: 19, formato: FORMATO.pesos, alinear: 'right' },
    ],
    filas: domicilios.length,
    vacia: 'No se cobró ningún domicilio en este periodo.',
    valores: (_f, i) => {
      const fila = domicilios[i];
      return [fila.nombre, fila.entregas, fila.valorPedidos, fila.valorDomicilios];
    },
    totales: (p, u) => [
      'Total',
      ...['B', 'C', 'D'].map((l) => ({ formula: `SUM(${l}${p}:${l}${u})` })),
    ],
  });
  if (domicilios.length) barras(hoja, `B${posicion.primera}:B${posicion.ultima}`);
  return posicion;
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
      'El arqueo de la caja al cerrar cada turno. Debería haber = base + efectivo cobrado (con las propinas en efectivo) − retiros y gastos. Diferencia = contado − lo que debería haber: en rojo los faltantes y en amarillo los sobrantes.',
    columnas: 10,
  });
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Cerró', ancho: 22, formato: FORMATO.fechaHora },
      { titulo: 'Cajero', ancho: 22 },
      { titulo: 'Base', ancho: 13, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Vendido', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Efectivo cobrado', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Retiros y gastos', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Debería haber', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Contado', ancho: 15, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Diferencia', ancho: 13, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Resultado', ancho: 12, alinear: 'center' },
    ],
    filas: cierres.length,
    vacia: 'La caja no se cerró en este periodo.',
    valores: (f, i) => {
      const cierre = cierres[i];
      return [
        cierre.cerradoEn,
        cierre.cajero,
        cierre.base,
        cierre.vendido,
        cierre.efectivo,
        cierre.retirosYEgresos,
        { formula: `C${f}+E${f}-F${f}` },
        cierre.contado,
        { formula: `H${f}-G${f}` },
        { formula: `IF(I${f}=0,"Cuadró",IF(I${f}<0,"Faltante","Sobrante"))` },
      ];
    },
    totales: (p, u) => [
      'Total',
      '',
      '',
      ...['D', 'E', 'F', 'G', 'H', 'I'].map((l) => ({ formula: `SUM(${l}${p}:${l}${u})` })),
      '',
    ],
  });
  if (cierres.length) {
    const { primera: p, ultima: u } = posicion;
    resaltar(hoja, `I${p}:J${u}`, `$J${p}="Faltante"`, COLOR.rosa50, COLOR.rosa700);
    resaltar(hoja, `I${p}:J${u}`, `$J${p}="Sobrante"`, COLOR.ambar50, COLOR.ambar700);
    resaltar(hoja, `J${p}:J${u}`, `$J${p}="Cuadró"`, COLOR.verde50, COLOR.verde700);
  }
  return posicion;
}

/** Los medios de pago de un restaurante, en el orden de la app. */
const MEDIOS = Object.freeze([
  ['efectivo', 'Efectivo'],
  ['tarjeta', 'Tarjeta'],
  ['transferencia', 'Transferencia'],
  ['otro', 'Otro'],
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
    ([clave]) => clave !== 'otro' || datos.dias.some((dia) => dia.pagos.otro !== 0),
  );
  const n = medios.length;
  const hoja = hojaNueva(libro, HOJAS.pagos, { negocio: textos.negocio, vertical: true });
  encabezadoDeHoja(hoja, {
    titulo: 'Medios de pago por día',
    subtitulo: textos.subtitulo,
    descripcion:
      'Lo cobrado con cada medio de pago, para cuadrar con el datáfono y el banco. Trae las propinas, porque el cliente las paga con la cuenta: el total cobrado es igual a las ventas más las propinas.',
    columnas: n + 2,
  });
  // Columnas: Fecha, un medio por columna y Total cobrado.
  const ultimaMedio = letra(1 + n);
  const cobrado = letra(2 + n);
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
    ],
    filas: datos.dias.length,
    valores: (f, i) => {
      const dia = datos.dias[i];
      return [
        dia.fecha,
        ...medios.map(([clave]) => dia.pagos[/** @type {keyof typeof dia.pagos} */ (clave)]),
        { formula: `SUM(B${f}:${ultimaMedio}${f})` },
      ];
    },
    totales: (p, u) => [
      'Total',
      ...Array.from({ length: n + 1 }, (_, c) => {
        const l = letra(2 + c);
        return { formula: `SUM(${l}${p}:${l}${u})` };
      }),
    ],
  });

  // Cuánto pesa cada medio en lo cobrado, debajo de los totales.
  const filaTotales = posicion.totales;
  const fila = hoja.getRow(filaTotales + 1);
  fila.height = 20;
  fila.getCell(1).value = 'Participación';
  for (let c = 2; c <= 2 + n; c++) {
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
  return posicion;
}

/** Los tipos de la hoja de anulaciones, mermas y gastos, en el orden de los totales. */
export const TIPOS_DE_MOVIMIENTO = Object.freeze(['Anulación', 'Merma', 'Retiro', 'Gasto']);

/**
 * Anulaciones, mermas, retiros y gastos, con quién lo hizo y quién lo autorizó.
 * @param {Libro} libro
 * @param {Datos} datos
 * @param {Textos} textos
 * @returns {{ filaDeTipo: Record<string, number> }} La fila de los totales de cada tipo.
 */
export function hojaMovimientos(libro, datos, textos) {
  const movimientos = datos.movimientos;
  const hoja = hojaNueva(libro, HOJAS.movimientos, { negocio: textos.negocio });
  encabezadoDeHoja(hoja, {
    titulo: 'Anulaciones, mermas y gastos',
    subtitulo: textos.subtitulo,
    descripcion:
      'Lo que se anuló, se perdió o salió del cajón sin ser una venta, con quién lo hizo. Las anulaciones nunca suman a las ventas; las mermas son a costo (lo que se perdió); los retiros son efectivo guardado aparte y los gastos se pagaron con el efectivo de la caja.',
    columnas: 7,
  });
  const posicion = tabla(hoja, {
    columnas: [
      { titulo: 'Fecha y hora', ancho: 22, formato: FORMATO.fechaHora },
      { titulo: 'Tipo', ancho: 12, alinear: 'center' },
      { titulo: 'Detalle', ancho: 38 },
      { titulo: 'Valor', ancho: 14, formato: FORMATO.pesos, alinear: 'right' },
      { titulo: 'Motivo', ancho: 38 },
      { titulo: 'Hizo', ancho: 20 },
      { titulo: 'Autorizó', ancho: 20 },
    ],
    filas: movimientos.length,
    vacia: 'No hubo anulaciones, mermas, retiros ni gastos en este periodo.',
    valores: (_f, i) => {
      const m = movimientos[i];
      return [m.fecha, m.tipo, m.detalle, m.valor, m.motivo, m.hizo, m.autorizo];
    },
  });
  const { primera: p, ultima: u } = posicion;
  if (movimientos.length) {
    const rango = `B${p}:B${u}`;
    resaltar(hoja, rango, `$B${p}="Anulación"`, COLOR.rosa50, COLOR.rosa700);
    resaltar(hoja, rango, `$B${p}="Merma"`, COLOR.ambar50, COLOR.ambar700);
    resaltar(hoja, rango, `OR($B${p}="Retiro",$B${p}="Gasto")`, COLOR.indigo50, COLOR.indigo700);
  }

  // Totales por tipo, debajo de la lista (el resumen los lee).
  const filaTitulo = u + 2;
  const titulo = hoja.getCell(`A${filaTitulo}`);
  titulo.value = 'Totales por tipo';
  titulo.font = { name: FUENTE, size: 11, bold: true, color: { argb: COLOR.indigo900 } };
  const tipos = `$B$${p}:$B$${u}`;
  const valores = `$D$${p}:$D$${u}`;
  /** @type {Record<string, number>} */
  const filaDeTipo = {};
  TIPOS_DE_MOVIMIENTO.forEach((tipo, i) => {
    const f = filaTitulo + 1 + i;
    filaDeTipo[tipo] = f;
    const fila = hoja.getRow(f);
    fila.getCell(1).value = tipo;
    fila.getCell(2).value = { formula: `COUNTIF(${tipos},A${f})` };
    fila.getCell(2).numFmt = FORMATO.entero;
    fila.getCell(4).value = { formula: `SUMIF(${tipos},A${f},${valores})` };
    fila.getCell(4).numFmt = FORMATO.pesos;
    fila.eachCell((celda) => {
      celda.font = { name: FUENTE, size: 10, color: { argb: COLOR.slate900 } };
      celda.border = { bottom: linea(COLOR.slate200) };
    });
    fila.getCell(1).alignment = { indent: 1 };
    fila.getCell(2).alignment = { horizontal: 'center' };
  });
  return { filaDeTipo };
}
