// @ts-check
// El informe del periodo en Excel de Zenda (GET /reportes/excel en un restaurante o cafetería):
// un libro con un resumen (tarjetas con las cifras, ventas por categoría y el contenido) y las
// hojas de detalle pensadas para un restaurante: platos, opciones, meseros y propinas,
// domicilios, cierres de caja, medios de pago, anulaciones, mermas y gastos, y promociones.
//
// Como en el de SuperZenda (informeExcel.js), el resumen no copia cifras: las lee con fórmulas de
// las otras hojas. Así, si el dueño corrige algo en el detalle, el resumen se pone al día solo.
import ExcelJS from 'exceljs';
import { COLOR, FORMATO, hojaNueva } from './estiloDelExcel.js';
import { DESCRIPCION_PROMOCIONES, HOJA_PROMOCIONES, hojaPromociones } from './hojaPromociones.js';
import {
  HOJAS,
  hojaCierres,
  hojaDomicilios,
  hojaMediosDePago,
  hojaMeseros,
  hojaMovimientos,
  hojaOpciones,
  hojaPlatos,
  hojaVentasPorDia,
} from './hojasDelRestaurante.js';
import {
  categoriasDeMayorAMenor,
  contenidoDelLibro,
  dibujarTarjetas,
  franjaDelResumen,
  tablaDelResumen,
  textoDelPeriodo,
} from './piezasDelResumen.js';

/** @typedef {import('./hojasDelRestaurante.js').Datos} Datos */
/** @typedef {import('./estiloDelExcel.js').Hoja} Hoja */

/**
 * Dónde quedó cada tabla (lo que devuelve cada hoja).
 * @typedef {object} Posiciones
 * @property {{ primera: number, ultima: number, totales: number }} dias
 * @property {{ primera: number, ultima: number, totales: number }} platos
 * @property {{ primera: number, ultima: number, totales: number }} cierres
 * @property {{ filaDeTipo: Record<string, number> }} movimientos
 */

/**
 * Arma el libro y lo devuelve como archivo .xlsx.
 * @param {Datos} datos
 * @returns {Promise<Buffer>}
 */
export async function crearInformeDelRestaurante(datos) {
  const periodo = textoDelPeriodo(datos.rango.desde, datos.rango.hasta);
  const textos = {
    negocio: datos.negocio.nombre,
    subtitulo: `${datos.negocio.nombre} · ${periodo}`,
  };

  const libro = new ExcelJS.Workbook();
  libro.creator = 'Zenda';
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
  const dias = hojaVentasPorDia(libro, datos, textos);
  const platos = hojaPlatos(libro, datos, textos);
  hojaOpciones(libro, datos, textos);
  hojaMeseros(libro, datos, textos);
  if (datos.domicilios) hojaDomicilios(libro, datos.domicilios, textos);
  const cierres = hojaCierres(libro, datos, textos);
  hojaMediosDePago(libro, datos, textos);
  const movimientos = hojaMovimientos(libro, datos, textos);
  if (datos.promociones) hojaPromociones(libro, datos.promociones, textos);

  // 1. La franja índigo, 2. las tarjetas, 3. ventas por categoría y 4. el contenido del libro.
  const posiciones = { dias, platos, cierres, movimientos };
  franjaDelResumen(resumen, { ...datos, periodo });
  dibujarTarjetas(resumen, tarjetas(datos, posiciones));
  const filaTotal = ventasPorCategoria(resumen, datos, posiciones, 16);
  contenidoDelLibro(
    resumen,
    filaTotal + 2,
    contenido({
      conDomicilios: Boolean(datos.domicilios),
      conPromociones: Boolean(datos.promociones),
    }),
  );

  return Buffer.from(await libro.xlsx.writeBuffer());
}

/**
 * Las ocho tarjetas del resumen: cada una lee su cifra de otra hoja.
 * @param {Datos} datos
 * @param {Posiciones} posiciones
 * @returns {import('./piezasDelResumen.js').Tarjeta[]}
 */
function tarjetas(datos, posiciones) {
  const de = (/** @type {string} */ nombre) => `'${nombre}'!`;
  const dias = de(HOJAS.dias);
  const movimientos = de(HOJAS.movimientos);
  const cierres = de(HOJAS.cierres);
  const { totales: totalDias } = posiciones.dias;
  const { primera: pc, ultima: uc, totales: totalCierres } = posiciones.cierres;
  const tipo = posiciones.movimientos.filaDeTipo;
  const cantidadDeDias = datos.dias.length;

  return [
    {
      titulo: 'Ventas',
      valor: { formula: `${dias}D${totalDias}` },
      formato: FORMATO.pesos,
      detalle: { formula: `${dias}E${totalDias}` },
      formatoDetalle: '"Sin impuesto: $ "#,##0',
    },
    {
      titulo: 'Pedidos',
      valor: { formula: `${dias}C${totalDias}` },
      formato: FORMATO.entero,
      detalle:
        cantidadDeDias > 1 ? { formula: `${dias}C${totalDias}/${cantidadDeDias}` } : 'En el día',
      formatoDetalle: cantidadDeDias > 1 ? '#,##0" al día en promedio"' : 'General',
    },
    {
      titulo: 'Ticket promedio',
      valor: { formula: `${dias}H${totalDias}` },
      formato: FORMATO.pesos,
      detalle: 'Lo que gasta cada mesa o cliente',
    },
    {
      titulo: 'Propinas',
      valor: { formula: `${dias}G${totalDias}` },
      formato: FORMATO.pesos,
      detalle: {
        formula: `IF(${dias}D${totalDias}=0,0,${dias}G${totalDias}/${dias}D${totalDias})`,
      },
      formatoDetalle: '0.0%" de las ventas"',
    },
    {
      titulo: 'Anulaciones',
      valor: { formula: `${movimientos}D${tipo['Anulación']}` },
      formato: FORMATO.pesos,
      detalle: { formula: `${movimientos}B${tipo['Anulación']}` },
      formatoDetalle: '[=1]0" pedido anulado";0" pedidos anulados"',
    },
    {
      titulo: 'Mermas (a costo)',
      valor: { formula: `${movimientos}D${tipo.Merma}` },
      formato: FORMATO.pesos,
      detalle: { formula: `${movimientos}B${tipo.Merma}` },
      formatoDetalle: '[=1]0" registro";0" registros"',
    },
    {
      titulo: 'Retiros y gastos',
      valor: { formula: `${movimientos}D${tipo.Retiro}+${movimientos}D${tipo.Gasto}` },
      formato: FORMATO.pesos,
      detalle: { formula: `${movimientos}B${tipo.Retiro}+${movimientos}B${tipo.Gasto}` },
      formatoDetalle: '[=1]0" retiro o gasto";0" retiros y gastos"',
    },
    {
      titulo: 'Diferencias de caja',
      valor: { formula: `${cierres}I${totalCierres}` },
      formato: FORMATO.pesos,
      detalle: datos.cierres.length
        ? { formula: `COUNTIF(${cierres}J${pc}:J${uc},"<>Cuadró")` }
        : 'La caja no se cerró',
      formatoDetalle: datos.cierres.length
        ? '[=1]0" cierre no cuadró";0" cierres no cuadraron"'
        : 'General',
    },
  ];
}

/**
 * Ventas por categoría del menú, de la que más vende a la que menos, con barras.
 * @param {Hoja} hoja
 * @param {Datos} datos
 * @param {Posiciones} posiciones
 * @param {number} filaTitulo
 * @returns {number} La fila de los totales.
 */
function ventasPorCategoria(hoja, datos, { platos }, filaTitulo) {
  const categorias = categoriasDeMayorAMenor(datos.platos);
  const columna = (/** @type {string} */ col) =>
    `'${HOJAS.platos}'!$${col}$${platos.primera}:$${col}$${platos.ultima}`;

  return tablaDelResumen(hoja, {
    filaTitulo,
    titulo: 'Ventas por categoría',
    columnas: [
      ['Categoría', 2, 3, 'left'],
      ['Cantidad', 4, 5, 'right'],
      ['Ventas', 6, 7, 'right'],
      ['Participación', 8, 9, 'left'],
    ],
    filas: categorias.length,
    vacia: 'No se vendió nada en este periodo.',
    columnaConBarras: 8,
    valores: (f, i, filaTotal) => [
      [2, categorias[i], 'General'],
      [4, { formula: `SUMIF(${columna('B')},B${f},${columna('C')})` }, FORMATO.entero],
      [6, { formula: `SUMIF(${columna('B')},B${f},${columna('D')})` }, FORMATO.pesos],
      [8, { formula: `IF($F$${filaTotal}=0,0,F${f}/$F$${filaTotal})` }, FORMATO.porcentaje],
    ],
    totales: (p, u) => [
      [2, 'Total', 'General'],
      [4, { formula: `SUM(D${p}:D${u})` }, FORMATO.entero],
      [6, { formula: `SUM(F${p}:F${u})` }, FORMATO.pesos],
      [8, { formula: `SUM(H${p}:H${u})` }, FORMATO.porcentaje],
    ],
  });
}

/**
 * Qué trae el libro: [hoja, descripción]. Las hojas de domicilios y de promociones van solo si
 * están en el libro.
 * @param {{ conDomicilios: boolean, conPromociones: boolean }} hojas
 * @returns {[string, string][]}
 */
function contenido({ conDomicilios, conPromociones }) {
  return [
    [HOJAS.dias, 'Pedidos, ventas, base, impuesto, propinas y ticket promedio de cada día.'],
    [HOJAS.platos, 'Del más vendido al menos vendido, con su participación y su clase ABC.'],
    [HOJAS.opciones, 'Las adiciones, el término y lo que se quitó, con las veces que se pidieron.'],
    [HOJAS.meseros, 'Lo que vendió cada mesero y sus propinas.'],
    ...(conDomicilios
      ? /** @type {[string, string][]} */ ([
          [HOJAS.domicilios, 'Las entregas de cada domiciliario y lo que se cobró por ellas.'],
        ])
      : []),
    [HOJAS.cierres, 'El arqueo de cada turno de caja: faltantes y sobrantes.'],
    [HOJAS.pagos, 'Efectivo, tarjeta y transferencia de cada día, para cuadrar con el banco.'],
    [HOJAS.movimientos, 'Pedidos anulados, mermas, retiros y gastos de caja, con quién los hizo.'],
    ...(conPromociones
      ? /** @type {[string, string][]} */ ([[HOJA_PROMOCIONES, DESCRIPCION_PROMOCIONES]])
      : []),
  ];
}
