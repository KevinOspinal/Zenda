// @ts-check
// Pruebas del informe en Excel de SuperZenda (GET /reportes/excel):
// - Con un día real de la tienda (ventas, una devolución, una anulación, una merma, un retiro y
//   el cierre de la caja), cada hoja trae las cifras de ese día.
// - El cierre de caja del Excel cuadra con el resumen del turno que ve la cajera.
// - Solo lo descargan el dueño y el administrador de un supermercado con el plan Super o Super Pro.
import ExcelJS from 'exceljs';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { hashearContrasena } from '../src/lib/contrasenas.js';
import { prisma } from '../src/lib/db.js';
import { hoyEnColombia } from '../src/lib/fechas.js';
import { conNegocio } from '../src/lib/negocio.js';
import { TIPO_EXCEL } from '../src/modules/menu/excelDeProductos.js';
import { nombreDelInforme, textoDelPeriodo } from '../src/modules/reportes/excel/informeExcel.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();
const CONTRASENA = 'Clave-de-prueba-2026';
const PIN = '5274';
const NOMBRES_DE_HOJAS = [
  'Resumen',
  'Ventas por día',
  'Productos',
  'Margen',
  'Cierres de caja',
  'Medios de pago',
  'Devoluciones y mermas',
];

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superAhorro;
const producto = { leche: '', arroz: '' };
const hoy = hoyEnColombia();
/** El resumen del turno justo antes de cerrar la caja (lo que vio la cajera). */
let resumenDelTurno = /** @type {any} */ (null);

/**
 * @param {'get' | 'post' | 'put'} metodo
 * @param {string} ruta
 * @param {string} encabezado
 * @param {Record<string, unknown>} [cuerpo]
 */
function llamar(metodo, ruta, encabezado, cuerpo) {
  const peticion = request(app)[metodo](ruta).set('Authorization', encabezado);
  return cuerpo ? peticion.send(cuerpo) : peticion;
}

/**
 * Descarga el informe como archivo (el cuerpo queda en un Buffer).
 * @param {string} encabezado
 * @param {string} [consulta]
 */
function descargarInforme(encabezado, consulta = `?desde=${hoy}&hasta=${hoy}`) {
  return request(app)
    .get(`/reportes/excel${consulta}`)
    .set('Authorization', encabezado)
    .buffer(true)
    .parse((respuesta, listo) => {
      /** @type {Buffer[]} */
      const partes = [];
      respuesta.on('data', (parte) => partes.push(parte));
      respuesta.on('end', () => listo(null, Buffer.concat(partes)));
    });
}

/** @param {Buffer} archivo */
async function abrirLibro(archivo) {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(/** @type {any} */ (archivo));
  return libro;
}

/**
 * Lo que dice una celda: el valor, o la fórmula si la tiene.
 * @param {ExcelJS.Worksheet} hoja
 * @param {string} direccion
 */
function celda(hoja, direccion) {
  const valor = hoja.getCell(direccion).value;
  if (valor && typeof valor === 'object' && 'formula' in valor) return `=${valor.formula}`;
  if (valor && typeof valor === 'object' && 'text' in valor) return valor.text;
  return valor;
}

/**
 * Una venta de la cajera.
 * @param {{ productoId: string, cantidad: string }[]} items
 * @param {string} total
 * @param {'efectivo' | 'tarjeta'} metodo
 */
async function vender(items, total, metodo) {
  const vendida = await llamar('post', '/ventas', superAhorro.encabezados.cajero, {
    uuidOffline: randomUUID(),
    cajaId: superAhorro.cajaId,
    items,
    totalEsperado: total,
    pagos: [{ metodo, monto: total, ...(metodo === 'efectivo' ? { recibido: total } : {}) }],
  });
  expect(vendida.status).toBe(201);
  return /** @type {string} */ (vendida.body.pedido.id);
}

beforeAll(async () => {
  superAhorro = await crearNegocioDePrueba('632000001', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });

  // 1. El catálogo: leche (con código de barras) y arroz, los dos con costo.
  await conNegocio(superAhorro.tenantId, async (tx) => {
    await tx.tenant.update({ where: { id: superAhorro.tenantId }, data: { ciudad: 'Pereira' } });
    /** @param {string} nombre */
    const categoria = async (nombre) =>
      (await tx.categoria.create({ data: { tenantId: superAhorro.tenantId, nombre } })).id;
    const lacteos = await categoria('Lácteos');
    const granos = await categoria('Granos');
    const base = { tenantId: superAhorro.tenantId, tipoImpuesto: 'exento', controlaStock: true };
    const leche = await tx.producto.create({
      data: {
        ...base,
        categoriaId: lacteos,
        nombre: 'Leche entera 1 L',
        precio: '4600',
        costo: '3000',
        stock: '40',
      },
    });
    await tx.codigoBarras.create({
      data: { tenantId: superAhorro.tenantId, productoId: leche.id, codigo: '7702001000017' },
    });
    const arroz = await tx.producto.create({
      data: {
        ...base,
        categoriaId: granos,
        nombre: 'Arroz blanco 1 kg',
        precio: '5600',
        costo: '4000',
        stock: '40',
      },
    });
    producto.leche = leche.id;
    producto.arroz = arroz.id;
  });

  // 2. La supervisora crea su PIN y la cajera abre la caja con $100.000 de base.
  const passwordHash = await hashearContrasena(CONTRASENA);
  await conNegocio(superAhorro.tenantId, (tx) =>
    tx.usuario.update({ where: { id: superAhorro.usuarios.supervisor }, data: { passwordHash } }),
  );
  await llamar('put', '/autorizaciones/pin', superAhorro.encabezados.supervisor, {
    contrasena: CONTRASENA,
    pin: PIN,
  });
  await llamar('post', '/caja/abrir', superAhorro.encabezados.cajero, {
    montoInicial: 100000,
    cajaId: superAhorro.cajaId,
  });

  // 3. El día: dos ventas que cuentan y una que se anula.
  const primera = await vender(
    [
      { productoId: producto.leche, cantidad: '2' },
      { productoId: producto.arroz, cantidad: '1' },
    ],
    '14800',
    'efectivo',
  );
  await vender([{ productoId: producto.arroz, cantidad: '3' }], '16800', 'tarjeta');
  const anulada = await vender([{ productoId: producto.leche, cantidad: '1' }], '4600', 'efectivo');
  const anulacion = await llamar(
    'post',
    `/pedidos/${anulada}/anular`,
    superAhorro.encabezados.supervisor,
    { motivo: 'El cliente no tenía con qué pagar' },
  );
  expect(anulacion.status).toBe(200);

  // 4. Devuelven una leche de la primera venta (con el PIN de la supervisora).
  const consulta = await llamar(
    'get',
    `/devoluciones/venta/${primera}`,
    superAhorro.encabezados.cajero,
  );
  const lineaLeche = consulta.body.items.find(
    (/** @type {any} */ item) => item.nombre === 'Leche entera 1 L',
  ).id;
  const devolucion = await llamar('post', '/devoluciones', superAhorro.encabezados.cajero, {
    pedidoId: primera,
    cajaId: superAhorro.cajaId,
    claveIdempotencia: randomUUID(),
    motivo: 'Venía abierta',
    items: [{ itemId: lineaLeche, cantidad: '1' }],
    supervisorId: superAhorro.usuarios.supervisor,
    pin: PIN,
  });
  expect(devolucion.status).toBe(201);

  // 5. Un arroz vencido sale del inventario, y se retiran $10.000 del cajón.
  const merma = await llamar('post', '/inventario/mermas', superAhorro.encabezados.supervisor, {
    productoId: producto.arroz,
    cantidad: 1,
    causa: 'vencido',
  });
  expect(merma.status).toBe(201);
  const retiro = await llamar('post', '/caja/movimientos', superAhorro.encabezados.cajero, {
    cajaId: superAhorro.cajaId,
    tipo: 'retiro',
    monto: '10000',
    motivo: 'A la caja fuerte',
    supervisorId: superAhorro.usuarios.supervisor,
    pin: PIN,
  });
  expect(retiro.status).toBe(201);

  // 6. La cajera cierra: cuenta $100.000 cuando debería haber $100.200 (faltan $200).
  resumenDelTurno = (
    await llamar('get', `/caja/actual?cajaId=${superAhorro.cajaId}`, superAhorro.encabezados.cajero)
  ).body.resumen;
  const cierre = await llamar('post', '/caja/cerrar', superAhorro.encabezados.cajero, {
    cajaId: superAhorro.cajaId,
    montoContado: 100000,
  });
  expect(cierre.status).toBe(200);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('textos del informe', () => {
  it('dice el periodo como lo diría una persona', () => {
    expect(textoDelPeriodo('2026-11-26', '2026-11-26')).toBe('26 de noviembre de 2026');
    expect(textoDelPeriodo('2026-10-01', '2026-10-31')).toBe('Del 1 al 31 de octubre de 2026');
    expect(textoDelPeriodo('2026-10-15', '2026-11-14')).toBe(
      'Del 15 de octubre al 14 de noviembre de 2026',
    );
    expect(textoDelPeriodo('2026-12-20', '2027-01-10')).toBe(
      'Del 20 de diciembre de 2026 al 10 de enero de 2027',
    );
  });

  it('el archivo se llama por su periodo', () => {
    expect(nombreDelInforme({ desde: '2026-10-01', hasta: '2026-10-31' })).toBe(
      'informe-2026-10-01-a-2026-10-31.xlsx',
    );
    expect(nombreDelInforme({ desde: '2026-11-26', hasta: '2026-11-26' })).toBe(
      'informe-2026-11-26.xlsx',
    );
  });
});

describe('el informe del día', () => {
  /** @type {ExcelJS.Workbook} */
  let libro;
  /** @param {string} nombre */
  const hoja = (nombre) => /** @type {ExcelJS.Worksheet} */ (libro.getWorksheet(nombre));

  beforeAll(async () => {
    const res = await descargarInforme(superAhorro.encabezados.dueno);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain(TIPO_EXCEL);
    expect(res.headers['content-disposition']).toBe(`attachment; filename=informe-${hoy}.xlsx`);
    libro = await abrirLibro(res.body);
  });

  it('trae las siete hojas, con el resumen primero', () => {
    expect(libro.worksheets.map((h) => h.name)).toEqual(NOMBRES_DE_HOJAS);
  });

  it('el resumen dice de qué negocio y de qué día es, y lee sus cifras de las otras hojas', () => {
    const resumen = hoja('Resumen');

    expect(celda(resumen, 'B2')).toBe('Informe de ventas');
    expect(celda(resumen, 'B3')).toBe('Negocio 632000001 · NIT 632000001 · Pereira');
    expect(celda(resumen, 'B4')).toMatch(
      new RegExp(`^${textoDelPeriodo(hoy, hoy)} · Generado por dueno 632000001 el `),
    );
    // Las tarjetas: ventas netas y margen salen de las filas de totales (la 7 con un solo día).
    expect(celda(resumen, 'B7')).toBe('VENTAS NETAS');
    expect(celda(resumen, 'B8')).toBe("='Ventas por día'!F7");
    expect(celda(resumen, 'H8')).toBe("='Margen'!F8");
    // Las categorías, de la que más vende a la que menos, con fórmulas sobre los productos.
    expect(celda(resumen, 'B18')).toBe('Granos');
    expect(celda(resumen, 'D18')).toBe("=SUMIF('Productos'!$C$6:$C$7,B18,'Productos'!$F$6:$F$7)");
    expect(celda(resumen, 'B19')).toBe('Lácteos');
    expect(celda(resumen, 'B20')).toBe('Total');
  });

  it('ventas por día: netas son las brutas menos lo devuelto, sin la venta anulada', () => {
    const dias = hoja('Ventas por día');

    expect(celda(dias, 'C6')).toBe(2);
    expect(celda(dias, 'D6')).toBe(31600);
    expect(celda(dias, 'E6')).toBe(4600);
    expect(celda(dias, 'F6')).toBe('=D6-E6');
    // Sin impuestos (no responsable): la base es lo neto.
    expect(celda(dias, 'G6')).toBe(27000);
    expect(celda(dias, 'H6')).toBe(0);
    expect(celda(dias, 'F7')).toBe('=SUM(F6:F6)');
  });

  it('productos: del que más vendió al que menos, con su código y lo devuelto restado', () => {
    const productos = hoja('Productos');

    expect([1, 2, 3, 5, 6].map((c) => productos.getRow(6).getCell(c).value)).toEqual([
      '',
      'Arroz blanco 1 kg',
      'Granos',
      4,
      22400,
    ]);
    expect([1, 2, 3, 5, 6].map((c) => productos.getRow(7).getCell(c).value)).toEqual([
      '7702001000017',
      'Leche entera 1 L',
      'Lácteos',
      1,
      4600,
    ]);
    expect(celda(productos, 'F8')).toBe('=SUM(F6:F7)');
  });

  it('margen: venta y costo de lo que quedó vendido', () => {
    const margen = hoja('Margen');

    expect([1, 4, 5].map((c) => margen.getRow(6).getCell(c).value)).toEqual([
      'Arroz blanco 1 kg',
      22400,
      16000,
    ]);
    expect([1, 4, 5].map((c) => margen.getRow(7).getCell(c).value)).toEqual([
      'Leche entera 1 L',
      4600,
      3000,
    ]);
    expect(celda(margen, 'F6')).toBe('=IF(E6="","Sin costo",D6-E6)');
  });

  it('el cierre de caja cuadra con el resumen del turno que vio la cajera', () => {
    const cierres = hoja('Cierres de caja');
    const fila = cierres.getRow(6);
    const numero = (/** @type {number} */ c) => /** @type {number} */ (fila.getCell(c).value);

    expect(fila.getCell(2).value).toBe('Caja 1');
    expect(fila.getCell(3).value).toBe('cajero 632000001');
    expect(numero(5)).toBe(Number(resumenDelTurno.totalVendido));
    // Debería haber = base + efectivo − retiros y egresos − devoluciones en efectivo.
    const deberiaHaber = numero(4) + numero(6) - numero(7) - numero(8);
    expect(deberiaHaber).toBe(Number(resumenDelTurno.efectivoEsperado));
    expect({
      base: numero(4),
      efectivo: numero(6),
      retiros: numero(7),
      devuelto: numero(8),
    }).toEqual({ base: 100000, efectivo: 14800, retiros: 10000, devuelto: 4600 });
    expect(deberiaHaber).toBe(100200);
    expect(numero(10)).toBe(100000);
    expect(celda(cierres, 'K6')).toBe('=J6-I6');
  });

  it('medios de pago: lo cobrado con cada uno, y lo devuelto sale del efectivo', () => {
    const pagos = hoja('Medios de pago');

    // Sin "Otro" (no se usó): Fecha, Efectivo, Tarjeta, Transferencia, Puntos, Total cobrado...
    expect(pagos.getRow(5).values).toEqual([
      undefined,
      'Fecha',
      'Efectivo',
      'Tarjeta',
      'Transferencia',
      'Puntos',
      'Total cobrado',
      'Devoluciones',
      'Total neto',
    ]);
    expect([2, 3, 4, 5, 7].map((c) => pagos.getRow(6).getCell(c).value)).toEqual([
      14800, 16800, 0, 0, 4600,
    ]);
  });

  it('devoluciones y mermas: cada una con quién la hizo y quién la autorizó', () => {
    const movimientos = hoja('Devoluciones y mermas');
    const filas = [6, 7, 8].map((f) => {
      const fila = movimientos.getRow(f);
      return {
        tipo: fila.getCell(2).value,
        productos: fila.getCell(5).value,
        valor: fila.getCell(6).value,
        motivo: fila.getCell(7).value,
        hizo: fila.getCell(8).value,
        autorizo: fila.getCell(9).value,
      };
    });

    // Del más antiguo al más reciente: la anulación, la devolución y la merma.
    expect(filas).toEqual([
      {
        tipo: 'Anulación',
        productos: '1 producto',
        valor: 4600,
        motivo: 'El cliente no tenía con qué pagar',
        hizo: 'supervisor 632000001',
        autorizo: 'supervisor 632000001',
      },
      {
        tipo: 'Devolución',
        productos: 'Leche entera 1 L × 1',
        valor: 4600,
        motivo: 'Venía abierta',
        hizo: 'cajero 632000001',
        autorizo: 'supervisor 632000001',
      },
      {
        tipo: 'Merma',
        productos: 'Arroz blanco 1 kg × 1',
        valor: 4000,
        motivo: 'Vencido',
        hizo: 'supervisor 632000001',
        autorizo: '',
      },
    ]);
    expect(movimientos.getRow(6).getCell(4).value).toMatch(/^\d{6}$/);
    // Los totales por tipo, que lee el resumen.
    expect(movimientos.getCell('A10').value).toBe('Totales por tipo');
    expect(celda(movimientos, 'F11')).toBe('=SUMIF($B$6:$B$8,A11,$F$6:$F$8)');
  });
});

describe('quién lo descarga', () => {
  it('un periodo sin movimientos también da un libro, con un renglón por día', async () => {
    const res = await descargarInforme(
      superAhorro.encabezados.administrador,
      '?desde=2020-02-01&hasta=2020-02-29',
    );

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('informe-2020-02-01-a-2020-02-29.xlsx');
    const libro = await abrirLibro(res.body);
    const dias = /** @type {ExcelJS.Worksheet} */ (libro.getWorksheet('Ventas por día'));
    // 29 días (2020 es bisiesto): de la fila 6 a la 34, y los totales en la 35.
    expect(dias.getCell('A35').value).toBe('Total');
    expect(libro.getWorksheet('Productos')?.getCell('A6').value).toBe(
      'No se vendió ningún producto en este periodo.',
    );
  });

  it('el plan Super lo trae; Super Esencial no', async () => {
    const enSuper = await crearNegocioDePrueba('632000002', {
      tipoNegocio: 'supermercado',
      plan: 'super',
    });
    const enEsencial = await crearNegocioDePrueba('632000003', {
      tipoNegocio: 'supermercado',
      plan: 'super_esencial',
    });

    const conElPlanSuper = await descargarInforme(enSuper.encabezados.dueno);
    const conSuperEsencial = await llamar('get', '/reportes/excel', enEsencial.encabezados.dueno);

    expect(conElPlanSuper.status).toBe(200);
    expect(conSuperEsencial.status).toBe(403);
    expect(conSuperEsencial.body.error.code).toBe('MODULO_NO_INCLUIDO');
  });

  it('la cajera no lo descarga y un restaurante no lo tiene', async () => {
    const restaurante = await crearNegocioDePrueba('632000004');

    const cajera = await llamar('get', '/reportes/excel', superAhorro.encabezados.cajero);
    const supervisora = await llamar('get', '/reportes/excel', superAhorro.encabezados.supervisor);
    const delRestaurante = await llamar('get', '/reportes/excel', restaurante.encabezados.dueno);

    expect(cajera.status).toBe(403);
    expect(supervisora.status).toBe(403);
    expect(delRestaurante.status).toBe(403);
    expect(delRestaurante.body.error.code).toBe('NO_DISPONIBLE_EN_ESTE_NEGOCIO');
  });

  it('valida el rango de fechas', async () => {
    const res = await llamar(
      'get',
      '/reportes/excel?desde=2026-11-30&hasta=2026-11-01',
      superAhorro.encabezados.dueno,
    );

    expect(res.status).toBe(400);
  });
});
