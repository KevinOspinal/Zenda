// @ts-check
// Pruebas del informe en Excel de Zenda (GET /reportes/excel en un restaurante): un día de
// trabajo de un restaurante (una mesa con propina, un pedido de mostrador, un domicilio, un
// pedido anulado, una merma, un gasto y un retiro de caja, y el cierre con un faltante) y lo que
// dice cada hoja del libro. También quién lo puede descargar.
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { hoyEnColombia } from '../src/lib/fechas.js';
import { conNegocio } from '../src/lib/negocio.js';
import { TIPO_EXCEL } from '../src/modules/menu/excelDeProductos.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();
const NOMBRES_DE_HOJAS = [
  'Resumen',
  'Ventas por día',
  'Platos y bebidas',
  'Opciones de los platos',
  'Meseros y propinas',
  'Domicilios',
  'Cierres de caja',
  'Medios de pago',
  'Anulaciones, mermas y gastos',
  'Promociones',
];

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let laFonda;
const ids = { bandeja: '', huevo: '', limonada: '', corona: '', domiciliario: '' };
const hoy = hoyEnColombia();
let mesas = 0;
/** El resumen del turno justo antes de cerrar la caja (lo que vio el cajero). */
let resumenDelTurno = /** @type {any} */ (null);

/**
 * @param {'get' | 'post' | 'patch'} metodo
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

/** Una mesa nueva (libre). */
async function nuevaMesa() {
  mesas += 1;
  const mesa = await conNegocio(laFonda.tenantId, (tx) =>
    tx.mesa.create({ data: { tenantId: laFonda.tenantId, nombre: `Mesa ${mesas}`, capacidad: 4 } }),
  );
  return mesa.id;
}

/**
 * Crea un pedido y devuelve lo que respondió el API.
 * @param {string} encabezado
 * @param {Record<string, unknown>} cuerpo
 */
async function crearPedido(encabezado, cuerpo) {
  const res = await llamar('post', '/pedidos', encabezado, cuerpo);
  expect(res.status).toBe(201);
  return res.body;
}

/**
 * Cobra un pedido.
 * @param {string} pedidoId
 * @param {Record<string, unknown>} cuerpo
 */
async function cobrar(pedidoId, cuerpo) {
  const res = await llamar(
    'post',
    `/pedidos/${pedidoId}/cobrar`,
    laFonda.encabezados.cajero,
    cuerpo,
  );
  expect(res.status).toBe(200);
  return res.body;
}

beforeAll(async () => {
  laFonda = await crearNegocioDePrueba('633000001');
  const { tenantId, encabezados } = laFonda;

  // 1. El menú: una bandeja con adiciones, una limonada y la Corona (con inventario y costo).
  await conNegocio(tenantId, async (tx) => {
    const fuertes = await tx.categoria.create({ data: { tenantId, nombre: 'Platos fuertes' } });
    const bebidas = await tx.categoria.create({ data: { tenantId, nombre: 'Bebidas' } });
    const base = { tenantId, tipoImpuesto: /** @type {const} */ ('impoconsumo') };
    const bandeja = await tx.producto.create({
      data: { ...base, categoriaId: fuertes.id, nombre: 'Bandeja paisa', precio: '30000' },
    });
    ids.bandeja = bandeja.id;
    ids.limonada = (
      await tx.producto.create({
        data: { ...base, categoriaId: bebidas.id, nombre: 'Limonada', precio: '6000' },
      })
    ).id;
    ids.corona = (
      await tx.producto.create({
        data: {
          ...base,
          categoriaId: bebidas.id,
          nombre: 'Corona',
          precio: '9000',
          costo: '4000',
          controlaStock: true,
          stock: '24',
        },
      })
    ).id;
    const adiciones = await tx.grupoOpciones.create({
      data: { tenantId, nombre: 'Adiciones', maximo: 3 },
    });
    ids.huevo = (
      await tx.opcion.create({
        data: { ...base, grupoId: adiciones.id, nombre: 'Huevo extra', precioExtra: '3000' },
      })
    ).id;
    await tx.productoGrupoOpciones.create({
      data: { tenantId, productoId: bandeja.id, grupoId: adiciones.id },
    });
  });
  const domiciliario = await llamar('post', '/domiciliarios', encabezados.administrador_zenda, {
    nombre: 'Pedro Gómez',
    telefono: '3001234567',
  });
  ids.domiciliario = domiciliario.body.id;

  // 2. El cajero abre la caja con $100.000.
  const apertura = await llamar('post', '/caja/abrir', encabezados.cajero, {
    montoInicial: 100000,
  });
  expect(apertura.status).toBe(201);

  // 3. La mesa del mesero: bandeja con huevo y una limonada ($39.000), con $3.900 de propina.
  const mesa = await crearPedido(encabezados.mesero, {
    mesaId: await nuevaMesa(),
    items: [
      { productoId: ids.bandeja, cantidad: 1, opciones: [ids.huevo] },
      { productoId: ids.limonada, cantidad: 1 },
    ],
  });
  expect(mesa.total).toBe('39000');
  await cobrar(mesa.id, {
    propina: '3900',
    pagos: [{ metodo: 'efectivo', monto: '42900', recibido: '50000' }],
  });

  // 4. Dos Coronas en el mostrador, con tarjeta ($18.000).
  const mostrador = await crearPedido(encabezados.cajero, {
    items: [{ productoId: ids.corona, cantidad: 2 }],
  });
  await cobrar(mostrador.id, { pagos: [{ metodo: 'tarjeta', monto: '18000' }] });

  // 5. Un domicilio: una limonada más los $3.000 del domicilio, contra entrega con Pedro.
  const domicilio = await crearPedido(encabezados.cajero, {
    tipo: 'domicilio',
    origen: 'whatsapp',
    nombreCliente: 'Juan',
    entrega: {
      telefono: '3109876543',
      direccion: 'Calle 10 # 5-20',
      formaPago: 'contra_entrega',
      pagaCon: '10000',
    },
    items: [{ productoId: ids.limonada, cantidad: 1 }],
  });
  expect(domicilio.total).toBe('9000');
  await llamar('post', `/pedidos/${domicilio.id}/enviar-cocina`, encabezados.cajero);
  const listo = await llamar('patch', `/pedidos/${domicilio.id}/cocina`, encabezados.cocina, {
    estadoCocina: 'listo',
  });
  expect(listo.status).toBe(200);
  const despacho = await llamar('post', `/pedidos/${domicilio.id}/despachar`, encabezados.cajero, {
    domiciliarioId: ids.domiciliario,
  });
  expect(despacho.status).toBe(200);
  await cobrar(domicilio.id, { pagos: [{ metodo: 'efectivo', monto: '9000' }] });

  // 6. Una mesa que se fue sin pedir: el dueño anula su pedido.
  const sinCobrar = await crearPedido(encabezados.mesero, {
    mesaId: await nuevaMesa(),
    items: [{ productoId: ids.limonada, cantidad: 1 }],
  });
  const anulado = await llamar('post', `/pedidos/${sinCobrar.id}/anular`, encabezados.dueno, {
    motivo: 'El cliente se fue',
  });
  expect(anulado.status).toBe(200);

  // 7. Una Corona rota (merma a costo: $4.000), el hielo ($12.000) y un retiro de $20.000.
  const merma = await llamar('post', '/inventario/mermas', encabezados.dueno, {
    productoId: ids.corona,
    cantidad: 1,
    causa: 'danado',
    nota: 'Botella rota',
  });
  expect(merma.status).toBe(201);
  const gasto = await llamar('post', '/caja/movimientos', encabezados.cajero, {
    tipo: 'egreso',
    monto: 12000,
    motivo: 'Hielo',
  });
  expect(gasto.status).toBe(201);
  const retiro = await llamar('post', '/caja/movimientos', encabezados.cajero, {
    tipo: 'retiro',
    monto: 20000,
    motivo: 'A la caja fuerte',
  });
  expect(retiro.status).toBe(201);

  // 8. El cierre: debería haber $100.000 + $51.900 en efectivo − $32.000 = $119.900 y cuenta
  //    $118.900 (falta $1.000).
  resumenDelTurno = (await llamar('get', '/caja/actual', encabezados.cajero)).body.resumen;
  expect(resumenDelTurno.efectivoEsperado).toBe('119900.00');
  const cierre = await llamar('post', '/caja/cerrar', encabezados.cajero, {
    montoContado: '118900',
  });
  expect(cierre.status).toBe(200);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('el informe del día de un restaurante', () => {
  /** @type {ExcelJS.Workbook} */
  let libro;
  /** @param {string} nombre */
  const hoja = (nombre) => /** @type {ExcelJS.Worksheet} */ (libro.getWorksheet(nombre));

  beforeAll(async () => {
    const res = await descargarInforme(laFonda.encabezados.dueno);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain(TIPO_EXCEL);
    expect(res.headers['content-disposition']).toBe(`attachment; filename=informe-${hoy}.xlsx`);
    libro = await abrirLibro(res.body);
  });

  it('trae las hojas de un restaurante, con el resumen primero, hecho con Zenda', () => {
    expect(libro.worksheets.map((h) => h.name)).toEqual(NOMBRES_DE_HOJAS);
    expect(libro.creator).toBe('Zenda');
    expect(hoja('Platos y bebidas').headerFooter.oddFooter).toContain('Informe hecho con Zenda');
  });

  it('el resumen lee sus cifras de las otras hojas', () => {
    const resumen = hoja('Resumen');

    expect(celda(resumen, 'B2')).toBe('Informe de ventas');
    expect(celda(resumen, 'B3')).toBe('Negocio 633000001 · NIT 633000001');
    expect(celda(resumen, 'B7')).toBe('VENTAS');
    expect(celda(resumen, 'B8')).toBe("='Ventas por día'!D7");
    expect(celda(resumen, 'H7')).toBe('PROPINAS');
    expect(celda(resumen, 'H8')).toBe("='Ventas por día'!G7");
    expect(celda(resumen, 'F11')).toBe('RETIROS Y GASTOS');
    expect(celda(resumen, 'F12')).toBe(
      "='Anulaciones, mermas y gastos'!D14+'Anulaciones, mermas y gastos'!D15",
    );
    expect(celda(resumen, 'H12')).toBe("='Cierres de caja'!I7");
    // Las categorías del menú, de la que más vende a la que menos.
    expect(celda(resumen, 'B18')).toBe('Platos fuertes');
    expect(celda(resumen, 'F18')).toBe(
      "=SUMIF('Platos y bebidas'!$B$6:$B$8,B18,'Platos y bebidas'!$D$6:$D$8)",
    );
    expect(celda(resumen, 'B19')).toBe('Bebidas');
    expect(celda(resumen, 'B20')).toBe('Total');
  });

  it('ventas por día: los tres pedidos cobrados, sin el anulado, y las propinas aparte', () => {
    const dias = hoja('Ventas por día');

    expect(celda(dias, 'C6')).toBe(3);
    expect(celda(dias, 'D6')).toBe(66000);
    // La base y el impuesto suman las ventas.
    expect(Number(celda(dias, 'E6')) + Number(celda(dias, 'F6'))).toBeCloseTo(66000, 2);
    expect(celda(dias, 'G6')).toBe(3900);
    expect(celda(dias, 'H6')).toBe('=IF(C6=0,0,D6/C6)');
    expect(celda(dias, 'A7')).toBe('Total');
  });

  it('platos y bebidas: del que más vendió al que menos, con sus adiciones', () => {
    const platos = hoja('Platos y bebidas');

    expect([celda(platos, 'A6'), celda(platos, 'C6'), celda(platos, 'D6')]).toEqual([
      'Bandeja paisa',
      1,
      33000,
    ]);
    expect([celda(platos, 'A7'), celda(platos, 'C7'), celda(platos, 'D7')]).toEqual([
      'Corona',
      2,
      18000,
    ]);
    // Dos limonadas: la de la mesa y la del domicilio (la anulada no cuenta).
    expect([celda(platos, 'A8'), celda(platos, 'C8'), celda(platos, 'D8')]).toEqual([
      'Limonada',
      2,
      12000,
    ]);
    expect(celda(platos, 'E6')).toBe('=IF($D$9=0,0,D6/$D$9)');
    expect(celda(platos, 'G6')).toBe('=IF(F6<=0.8,"A",IF(F6<=0.95,"B","C"))');
  });

  it('opciones: las veces que se pidió cada una y lo que se cobró de más', () => {
    const opciones = hoja('Opciones de los platos');

    expect(['A6', 'B6', 'C6', 'D6'].map((d) => celda(opciones, d))).toEqual([
      'Adiciones',
      'Huevo extra',
      1,
      3000,
    ]);
  });

  it('meseros: lo que vendió cada uno, con sus propinas', () => {
    const meseros = hoja('Meseros y propinas');

    expect(['A6', 'B6', 'C6', 'E6'].map((d) => celda(meseros, d))).toEqual([
      'mesero 633000001',
      1,
      39000,
      3900,
    ]);
    // El cajero registró el mostrador y el domicilio.
    expect(['A7', 'B7', 'C7', 'E7'].map((d) => celda(meseros, d))).toEqual([
      'cajero 633000001',
      2,
      27000,
      0,
    ]);
    expect(celda(meseros, 'F6')).toBe('=IF($C$8=0,0,C6/$C$8)');
  });

  it('domicilios: las entregas de cada domiciliario', () => {
    const domicilios = hoja('Domicilios');

    expect(['A6', 'B6', 'C6', 'D6'].map((d) => celda(domicilios, d))).toEqual([
      'Pedro Gómez',
      1,
      9000,
      3000,
    ]);
  });

  it('el cierre de caja cuadra con el resumen del turno que vio el cajero', () => {
    const cierres = hoja('Cierres de caja');

    expect(celda(cierres, 'B6')).toBe('cajero 633000001');
    expect(celda(cierres, 'C6')).toBe(100000);
    expect(celda(cierres, 'D6')).toBe(Number(resumenDelTurno.totalVendido));
    expect(celda(cierres, 'E6')).toBe(Number(resumenDelTurno.ventasPorMetodo.efectivo));
    expect(celda(cierres, 'F6')).toBe(32000);
    expect(celda(cierres, 'G6')).toBe('=C6+E6-F6');
    // 100.000 + 51.900 − 32.000 = 119.900, lo que esperaba el resumen del turno.
    expect(100000 + Number(celda(cierres, 'E6')) - 32000).toBe(
      Number(resumenDelTurno.efectivoEsperado),
    );
    expect(celda(cierres, 'H6')).toBe(118900);
    expect(celda(cierres, 'I6')).toBe('=H6-G6');
  });

  it('medios de pago: lo cobrado con cada uno, con las propinas', () => {
    const pagos = hoja('Medios de pago');

    expect(['A5', 'B5', 'C5', 'D5', 'E5'].map((d) => celda(pagos, d))).toEqual([
      'Fecha',
      'Efectivo',
      'Tarjeta',
      'Transferencia',
      'Total cobrado',
    ]);
    expect(celda(pagos, 'B6')).toBe(51900);
    expect(celda(pagos, 'C6')).toBe(18000);
    expect(celda(pagos, 'E6')).toBe('=SUM(B6:D6)');
    expect(celda(pagos, 'A8')).toBe('Participación');
  });

  it('anulaciones, mermas y gastos: cada uno con quién lo hizo', () => {
    const movimientos = hoja('Anulaciones, mermas y gastos');
    const fila = (/** @type {number} */ f) =>
      ['B', 'C', 'D', 'E', 'F', 'G'].map((l) => celda(movimientos, `${l}${f}`));

    expect(fila(6)).toEqual([
      'Anulación',
      'Mesa 2 · 1 producto',
      6000,
      'El cliente se fue',
      'dueno 633000001',
      'dueno 633000001',
    ]);
    expect(fila(7)).toEqual([
      'Merma',
      'Corona × 1',
      4000,
      'Dañado: Botella rota',
      'dueno 633000001',
      '',
    ]);
    expect(fila(8)).toEqual([
      'Gasto',
      'Pagado con el efectivo de la caja',
      12000,
      'Hielo',
      'cajero 633000001',
      'cajero 633000001',
    ]);
    expect(fila(9)[0]).toBe('Retiro');
    // Los totales por tipo, que lee el resumen.
    expect(celda(movimientos, 'A11')).toBe('Totales por tipo');
    expect(['A12', 'A13', 'A14', 'A15'].map((d) => celda(movimientos, d))).toEqual([
      'Anulación',
      'Merma',
      'Retiro',
      'Gasto',
    ]);
    expect(celda(movimientos, 'D14')).toBe('=SUMIF($B$6:$B$9,A14,$D$6:$D$9)');
  });
});

describe('quién descarga el informe de un restaurante', () => {
  it('sin domicilios, promociones ni ventas: sin esas hojas y con las tablas vacías', async () => {
    const sinDomicilios = await crearNegocioDePrueba('633000002');
    await prisma.tenant.update({
      where: { id: sinDomicilios.tenantId },
      data: { modulosQuitados: ['domicilios', 'promociones'] },
    });

    const res = await descargarInforme(
      sinDomicilios.encabezados.administrador,
      '?desde=2020-02-01&hasta=2020-02-29',
    );

    expect(res.status).toBe(200);
    const libro = await abrirLibro(res.body);
    expect(libro.worksheets.map((h) => h.name)).toEqual(
      NOMBRES_DE_HOJAS.filter((nombre) => !['Domicilios', 'Promociones'].includes(nombre)),
    );
    // 29 días: de la fila 6 a la 34, y los totales en la 35.
    expect(libro.getWorksheet('Ventas por día')?.getCell('A35').value).toBe('Total');
    expect(libro.getWorksheet('Platos y bebidas')?.getCell('A6').value).toBe(
      'No se vendió ningún plato en este periodo.',
    );
  });

  it('viene en el plan Pro; el plan Restaurante no lo trae', async () => {
    const enRestaurante = await crearNegocioDePrueba('633000003', { plan: 'restaurante' });

    const res = await llamar('get', '/reportes/excel', enRestaurante.encabezados.dueno);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('MODULO_NO_INCLUIDO');
  });

  it('el cajero y el mesero no lo descargan', async () => {
    const cajero = await llamar('get', '/reportes/excel', laFonda.encabezados.cajero);
    const mesero = await llamar('get', '/reportes/excel', laFonda.encabezados.mesero);

    expect(cajero.status).toBe(403);
    expect(mesero.status).toBe(403);
  });
});
