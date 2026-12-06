// @ts-check
// Pruebas de las promociones en los restaurantes (Zenda):
// - El cálculo sin base de datos: la hora feliz, los días, el 2x1 con la unidad más barata y el
//   descuento con adiciones.
// - En los pedidos: el 2x1 entre rondas, quitar un plato, dividir la cuenta (cada una se calcula
//   sola) y su vista previa, el descuento repartido entre el plato y sus adiciones según su
//   impuesto, el cobro y la hora en que se pidió cada plato.
// - El menú del mesero: las de hoy con sus días y su franja.
// - Los reportes: cuánto se descontó con cada una, también en el Excel.
// - Quién las tiene: el plan Pro sí y el plan Restaurante no; en SuperZenda no hay hora feliz.
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { hoyEnColombia } from '../src/lib/fechas.js';
import { conNegocio } from '../src/lib/negocio.js';
import {
  descuentosDeLaPromocion,
  descuentosDelPedido,
  momentoEnColombia,
  rigeEn,
} from '../src/modules/promociones/calculoDelRestaurante.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** Una hora del día como la guarda Prisma. */
const hora = (/** @type {string} */ hhmm) => new Date(`1970-01-01T${hhmm}:00Z`);
/** Un momento en hora de Colombia (UTC−5). */
const enColombia = (/** @type {string} */ fechaHora) => new Date(`${fechaHora}:00-05:00`);

/** Una promoción con lo mínimo, para el cálculo. */
const SIN_HORARIO = Object.freeze({
  desde: null,
  hasta: null,
  diasSemana: /** @type {number[]} */ ([]),
  horaDesde: null,
  horaHasta: null,
});

describe('cálculo de las promociones de un restaurante', () => {
  it('la hora feliz: incluye la hora de inicio y no la de fin', () => {
    const horaFeliz = { ...SIN_HORARIO, horaDesde: hora('17:00'), horaHasta: hora('19:00') };

    // El viernes 4 de diciembre de 2026.
    expect(rigeEn(horaFeliz, enColombia('2026-12-04T16:59'))).toBe(false);
    expect(rigeEn(horaFeliz, enColombia('2026-12-04T17:00'))).toBe(true);
    expect(rigeEn(horaFeliz, enColombia('2026-12-04T18:59'))).toBe(true);
    expect(rigeEn(horaFeliz, enColombia('2026-12-04T19:00'))).toBe(false);
  });

  it('los días de la semana, y una franja que pasa la medianoche es del día en que empieza', () => {
    const viernesEnLaNoche = {
      ...SIN_HORARIO,
      diasSemana: [5],
      horaDesde: hora('22:00'),
      horaHasta: hora('02:00'),
    };

    expect(momentoEnColombia(enColombia('2026-12-04T23:00')).diaSemana).toBe(5);
    expect(rigeEn(viernesEnLaNoche, enColombia('2026-12-04T23:00'))).toBe(true);
    // El sábado a la 1:00 a. m. todavía es la noche del viernes.
    expect(rigeEn(viernesEnLaNoche, enColombia('2026-12-05T01:00'))).toBe(true);
    expect(rigeEn(viernesEnLaNoche, enColombia('2026-12-05T23:00'))).toBe(false);
    expect(rigeEn(viernesEnLaNoche, enColombia('2026-12-04T01:00'))).toBe(false);
  });

  it('las fechas, en hora de Colombia', () => {
    const diciembre = {
      ...SIN_HORARIO,
      desde: new Date('2026-12-01T00:00:00Z'),
      hasta: new Date('2026-12-31T00:00:00Z'),
    };

    // 30 de noviembre a las 11:30 p. m. en Colombia (ya es 1 de diciembre en UTC).
    expect(rigeEn(diciembre, enColombia('2026-11-30T23:30'))).toBe(false);
    expect(rigeEn(diciembre, enColombia('2026-12-31T23:30'))).toBe(true);
  });

  it('en un 2x1 sale gratis la unidad más barata, con sus adiciones', () => {
    const dosPorUno = {
      ...SIN_HORARIO,
      id: 'p',
      productoId: 'hamburguesa',
      tipo: /** @type {const} */ ('lleve_pague'),
      lleve: 2,
      pague: 1,
    };
    const platos = [
      // Con tocineta ($24.000) y sencilla ($20.000), en rondas distintas.
      plato('a', 1, '24000', '20000'),
      plato('b', 1, '20000', '20000'),
      plato('c', 1, '24000', '20000'),
    ];

    const descuentos = descuentosDeLaPromocion(dosPorUno, platos);

    // Tres unidades: una gratis, la sencilla.
    expect([...descuentos].map(([id, valor]) => [id, valor.toString()])).toEqual([['b', '20000']]);
  });

  it('el porcentaje incluye las adiciones; el precio por cantidad no', () => {
    const veintePorCiento = {
      ...SIN_HORARIO,
      id: 'p',
      productoId: 'x',
      tipo: /** @type {const} */ ('descuento'),
      porcentaje: '20',
    };
    const desdeTres = {
      ...SIN_HORARIO,
      id: 'q',
      productoId: 'x',
      tipo: /** @type {const} */ ('precio_por_cantidad'),
      cantidadMinima: '3',
      precioPromocion: '15000',
    };
    const platos = [plato('a', 2, '24000', '20000'), plato('b', 1, '20000', '20000')];

    expect(descuentosDeLaPromocion(veintePorCiento, platos).get('a')?.toString()).toBe('9600');
    // Desde 3, cada plato vale $15.000: $5.000 menos por unidad; la tocineta se cobra.
    const porCantidad = descuentosDeLaPromocion(desdeTres, platos);
    expect(porCantidad.get('a')?.toString()).toBe('10000');
    expect(porCantidad.get('b')?.toString()).toBe('5000');
  });

  it('a cada producto, la promoción que más le descuenta entre las que regían', () => {
    const pedido = [plato('a', 2, '10000', '10000', enColombia('2026-12-04T18:00'))];
    const diezPorCiento = {
      ...SIN_HORARIO,
      id: 'diez',
      productoId: 'x',
      tipo: /** @type {const} */ ('descuento'),
      porcentaje: '10',
    };
    const horaFeliz = {
      ...SIN_HORARIO,
      id: 'feliz',
      productoId: 'x',
      tipo: /** @type {const} */ ('descuento'),
      porcentaje: '50',
      horaDesde: hora('20:00'),
      horaHasta: hora('22:00'),
    };

    // A las 6:00 p. m. la hora feliz no regía.
    expect(descuentosDelPedido([diezPorCiento, horaFeliz], pedido).get('a')).toMatchObject({
      promocionId: 'diez',
    });
  });
});

/**
 * Un plato para el cálculo.
 * @param {string} id
 * @param {number} cantidad
 * @param {string} precioUnitario Con las adiciones.
 * @param {string} precioDelPlato
 * @param {Date} [creadoEn]
 */
function plato(id, cantidad, precioUnitario, precioDelPlato, creadoEn = new Date()) {
  return { id, productoId: 'x', cantidad, precioUnitario, precioDelPlato, creadoEn };
}

// ───────────────────────────── En los pedidos ─────────────────────────────

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let laFonda;
const ids = { corona: '', hamburguesa: '', tocineta: '' };
let mesas = 0;

/**
 * @param {'get' | 'post' | 'put' | 'delete'} metodo
 * @param {string} ruta
 * @param {string} encabezado
 * @param {Record<string, unknown>} [cuerpo]
 */
function llamar(metodo, ruta, encabezado, cuerpo) {
  const peticion = request(app)[metodo](ruta).set('Authorization', encabezado);
  return cuerpo ? peticion.send(cuerpo) : peticion;
}

/** Un pedido en una mesa nueva, tomado por el mesero. */
async function pedidoEnMesa(/** @type {Record<string, unknown>[]} */ items) {
  mesas += 1;
  const mesa = await conNegocio(laFonda.tenantId, (tx) =>
    tx.mesa.create({ data: { tenantId: laFonda.tenantId, nombre: `Mesa ${mesas}`, capacidad: 4 } }),
  );
  const res = await llamar('post', '/pedidos', laFonda.encabezados.mesero, {
    mesaId: mesa.id,
    items,
  });
  expect(res.status).toBe(201);
  return res.body;
}

/**
 * Crea una promoción como el dueño y devuelve su id.
 * @param {Record<string, unknown>} datos
 */
async function crearPromocion(datos) {
  const res = await llamar('post', '/promociones', laFonda.encabezados.dueno, datos);
  expect(res.status).toBe(201);
  return /** @type {string} */ (res.body.id);
}

/**
 * Pausa una promoción (para que no se cruce con las demás pruebas).
 * @param {string} id
 * @param {Record<string, unknown>} datos
 */
async function pausar(id, datos) {
  const res = await llamar('put', `/promociones/${id}`, laFonda.encabezados.dueno, {
    ...datos,
    activa: false,
  });
  expect(res.status).toBe(200);
}

/** La hora de ahora en Colombia más unos minutos, como HH:MM. */
function horaDentroDe(/** @type {number} */ minutos) {
  const { minuto } = momentoEnColombia(new Date());
  const total = (((minuto + minutos) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

beforeAll(async () => {
  laFonda = await crearNegocioDePrueba('634000001');
  const { tenantId } = laFonda;
  await conNegocio(tenantId, async (tx) => {
    const categoria = await tx.categoria.create({ data: { tenantId, nombre: 'Carta' } });
    const base = {
      tenantId,
      categoriaId: categoria.id,
      tipoImpuesto: /** @type {const} */ ('impoconsumo'),
    };
    ids.corona = (
      await tx.producto.create({ data: { ...base, nombre: 'Corona', precio: '9000' } })
    ).id;
    const hamburguesa = await tx.producto.create({
      data: { ...base, nombre: 'Hamburguesa', precio: '20000' },
    });
    ids.hamburguesa = hamburguesa.id;
    const adiciones = await tx.grupoOpciones.create({
      data: { tenantId, nombre: 'Adiciones', maximo: 2 },
    });
    // La tocineta sin impuesto: así el descuento se reparte entre dos tarifas distintas.
    ids.tocineta = (
      await tx.opcion.create({
        data: {
          tenantId,
          grupoId: adiciones.id,
          nombre: 'Tocineta',
          precioExtra: '4000',
          tipoImpuesto: 'exento',
        },
      })
    ).id;
    await tx.productoGrupoOpciones.create({
      data: { tenantId, productoId: hamburguesa.id, grupoId: adiciones.id },
    });
  });
  const apertura = await llamar('post', '/caja/abrir', laFonda.encabezados.cajero, {
    montoInicial: 100000,
  });
  expect(apertura.status).toBe(201);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('promociones en los pedidos de un restaurante', () => {
  const dosPorUno = {
    productoId: '',
    nombre: 'Corona 2x1',
    tipo: 'lleve_pague',
    lleve: 2,
    pague: 1,
  };
  let promocion = '';

  beforeAll(async () => {
    dosPorUno.productoId = ids.corona;
    promocion = await crearPromocion(dosPorUno);
  });
  afterAll(() => pausar(promocion, dosPorUno));

  it('el 2x1 vale aunque la segunda llegue en otra ronda, y se cobra con el descuento', async () => {
    const pedido = await pedidoEnMesa([{ productoId: ids.corona, cantidad: 1 }]);
    expect(pedido.total).toBe('9000');

    const ronda = await llamar('post', `/pedidos/${pedido.id}/items`, laFonda.encabezados.mesero, {
      productoId: ids.corona,
      cantidad: 1,
    });

    expect(ronda.status).toBe(200);
    expect(ronda.body.total).toBe('9000');
    // La gratis es una de las dos, con el nombre de la promoción para la cuenta.
    const conDescuento = ronda.body.items.filter((/** @type {any} */ i) => i.descuento !== '0');
    expect(conDescuento).toHaveLength(1);
    expect(conDescuento[0]).toMatchObject({
      descuento: '9000',
      promocion: { nombre: 'Corona 2x1' },
    });

    const cobro = await llamar('post', `/pedidos/${pedido.id}/cobrar`, laFonda.encabezados.cajero, {
      pagos: [{ metodo: 'efectivo', monto: '9000' }],
    });
    expect(cobro.status).toBe(200);
    expect(cobro.body.pedido.total).toBe('9000');
  });

  it('al quitar una, la otra vuelve a su precio', async () => {
    const pedido = await pedidoEnMesa([{ productoId: ids.corona, cantidad: 2 }]);
    expect(pedido.total).toBe('9000');
    const ronda = await llamar('post', `/pedidos/${pedido.id}/items`, laFonda.encabezados.mesero, {
      productoId: ids.corona,
      cantidad: 1,
    });
    // Tres Coronas: una gratis.
    expect(ronda.body.total).toBe('18000');

    const nueva = ronda.body.items.find((/** @type {any} */ i) => i.cantidad === '1');
    const sinLaTercera = await llamar(
      'delete',
      `/pedidos/${pedido.id}/items/${nueva.id}`,
      laFonda.encabezados.mesero,
    );

    expect(sinLaTercera.status).toBe(200);
    expect(sinLaTercera.body.total).toBe('9000');
  });

  it('al dividir la cuenta, cada una se calcula sola', async () => {
    const pedido = await pedidoEnMesa([{ productoId: ids.corona, cantidad: 2 }]);
    expect(pedido.total).toBe('9000');

    const division = await llamar(
      'post',
      `/pedidos/${pedido.id}/dividir`,
      laFonda.encabezados.cajero,
      {
        items: [{ itemId: pedido.items[0].id, cantidad: '1' }],
      },
    );

    expect(division.status).toBe(201);
    // Una Corona en cada cuenta: ya no hay 2x1.
    expect(division.body.original.total).toBe('9000');
    expect(division.body.nuevo.total).toBe('9000');
    // La unidad que pasó conserva la hora en que se pidió.
    const [original, nuevo] = await conNegocio(laFonda.tenantId, (tx) =>
      Promise.all(
        [division.body.original.id, division.body.nuevo.id].map((pedidoId) =>
          tx.itemPedido.findFirstOrThrow({ where: { pedidoId }, select: { creadoEn: true } }),
        ),
      ),
    );
    expect(nuevo.creadoEn.getTime()).toBe(original.creadoEn.getTime());
  });

  it('la vista previa de dividir: cada cuenta con sus promociones, sin cambiar nada', async () => {
    const pedido = await pedidoEnMesa([{ productoId: ids.corona, cantidad: 4 }]);
    // Cuatro Coronas: dos gratis.
    expect(pedido.total).toBe('18000');
    const simular = (/** @type {string} */ cantidad) =>
      llamar('post', `/pedidos/${pedido.id}/dividir/simular`, laFonda.encabezados.mesero, {
        items: [{ itemId: pedido.items[0].id, cantidad }],
      });

    const dosYDos = await simular('2');
    const tresYUna = await simular('1');
    const todas = await simular('4');

    // Dos y dos: un 2x1 en cada cuenta.
    expect(dosYDos.status).toBe(200);
    expect(dosYDos.body).toEqual({
      original: { total: '9000', ahorro: '9000.00' },
      nuevo: { total: '9000', ahorro: '9000.00' },
    });
    // Tres y una: el 2x1 queda en la original; la que pasa sola paga completa.
    expect(tresYUna.body).toEqual({
      original: { total: '18000', ahorro: '9000.00' },
      nuevo: { total: '9000', ahorro: '0.00' },
    });
    // Las mismas reglas de dividir: la original no puede quedar vacía.
    expect(todas.status).toBe(422);
    expect(todas.body.error.code).toBe('DIVISION_INVALIDA');
    // El pedido sigue como estaba.
    const despues = await llamar('get', `/pedidos/${pedido.id}`, laFonda.encabezados.mesero);
    expect(despues.body.total).toBe('18000');
    expect(despues.body.items).toHaveLength(1);
  });

  it('los reportes dicen cuánto se descontó con cada promoción, también en el Excel', async () => {
    const hoy = hoyEnColombia();
    // Hasta aquí se cobró un solo pedido con promoción: el del 2x1 entre rondas.
    const reporte = await llamar(
      'get',
      `/reportes/promociones?desde=${hoy}&hasta=${hoy}`,
      laFonda.encabezados.dueno,
    );

    expect(reporte.status).toBe(200);
    expect(reporte.body).toMatchObject({
      total: '9000.00',
      cuentas: 1,
      promociones: [
        {
          promocionId: promocion,
          nombre: 'Corona 2x1',
          producto: 'Corona',
          cuentas: 1,
          descuento: '9000.00',
        },
      ],
    });

    const excel = await request(app)
      .get(`/reportes/excel?desde=${hoy}&hasta=${hoy}`)
      .set('Authorization', laFonda.encabezados.dueno)
      .buffer(true)
      .parse((respuesta, listo) => {
        /** @type {Buffer[]} */
        const partes = [];
        respuesta.on('data', (parte) => partes.push(parte));
        respuesta.on('end', () => listo(null, Buffer.concat(partes)));
      });
    const libro = new ExcelJS.Workbook();
    await libro.xlsx.load(excel.body);
    const hoja = /** @type {ExcelJS.Worksheet} */ (libro.getWorksheet('Promociones'));
    expect(hoja.getRow(6).values).toEqual([
      undefined,
      'Corona 2x1',
      'Corona',
      1,
      9000,
      { formula: 'IF(C6=0,0,D6/C6)' },
    ]);
    expect(hoja.getCell('D7').value).toEqual({ formula: 'SUM(D6:D6)' });
  });
});

describe('el descuento con adiciones y la hora feliz', () => {
  it('el porcentaje se reparte entre el plato y sus adiciones, cada uno con su impuesto', async () => {
    const datos = {
      productoId: ids.hamburguesa,
      nombre: 'Hamburguesa 20 %',
      tipo: 'descuento',
      porcentaje: '20',
    };
    const id = await crearPromocion(datos);

    const pedido = await pedidoEnMesa([
      { productoId: ids.hamburguesa, cantidad: 1, opciones: [ids.tocineta] },
    ]);

    // $24.000 − 20 % = $19.200: el plato queda en $16.000 (con INC del 8 %: base $14.814,81 e
    // impuesto $1.185,18, y el centavo que falta va al ajuste) y la tocineta en $3.200 (sin
    // impuesto).
    expect(pedido.items[0].descuento).toBe('4800');
    expect(pedido).toMatchObject({
      total: '19200',
      subtotal: '18014.81',
      impuestos: '1185.18',
      ajusteRedondeo: '0.01',
    });
    await pausar(id, datos);
  });

  it('cuenta la hora en que se pidió cada plato', async () => {
    const horaFeliz = {
      productoId: ids.corona,
      nombre: 'Hora feliz',
      tipo: 'descuento',
      porcentaje: '50',
      horaDesde: horaDentroDe(-60),
      horaHasta: horaDentroDe(60),
    };
    const masTarde = {
      ...horaFeliz,
      nombre: 'Más tarde',
      porcentaje: '30',
      horaDesde: horaDentroDe(60),
      horaHasta: horaDentroDe(120),
    };
    const id = await crearPromocion(horaFeliz);
    const otra = await crearPromocion(masTarde);

    const pedido = await pedidoEnMesa([{ productoId: ids.corona, cantidad: 1 }]);

    // Rige la que va de una hora antes a una hora después; la otra todavía no.
    expect(pedido.items[0]).toMatchObject({
      descuento: '4500',
      promocion: { nombre: 'Hora feliz' },
    });
    expect(pedido.total).toBe('4500');
    await pausar(id, horaFeliz);
    await pausar(otra, masTarde);
  });

  it('cuenta el día de la semana', async () => {
    const hoy = momentoEnColombia(new Date()).diaSemana;
    const otrosDias = {
      productoId: ids.corona,
      nombre: 'Otros días',
      tipo: 'descuento',
      porcentaje: '50',
      diasSemana: [0, 1, 2, 3, 4, 5, 6].filter((dia) => dia !== hoy),
    };
    const id = await crearPromocion(otrosDias);

    const pedido = await pedidoEnMesa([{ productoId: ids.corona, cantidad: 1 }]);

    expect(pedido.total).toBe('9000');
    const lista = await llamar('get', '/promociones', laFonda.encabezados.administrador);
    expect(lista.body.find((/** @type {any} */ p) => p.id === id)).toMatchObject({
      diasSemana: otrosDias.diasSemana,
      horaDesde: null,
      horaHasta: null,
    });
    await pausar(id, otrosDias);
  });
});

describe('quién tiene las promociones de los restaurantes', () => {
  it('la franja va completa y no empieza y termina a la misma hora', async () => {
    const base = { productoId: ids.corona, nombre: 'Mal', tipo: 'descuento', porcentaje: '10' };

    const sinFin = await llamar('post', '/promociones', laFonda.encabezados.dueno, {
      ...base,
      horaDesde: '17:00',
    });
    const igual = await llamar('post', '/promociones', laFonda.encabezados.dueno, {
      ...base,
      horaDesde: '17:00',
      horaHasta: '17:00',
    });
    const malEscrita = await llamar('post', '/promociones', laFonda.encabezados.dueno, {
      ...base,
      horaDesde: '5 pm',
      horaHasta: '19:00',
    });

    expect([sinFin.status, igual.status, malEscrita.status]).toEqual([400, 400, 400]);
  });

  it('el cajero y el mesero no las manejan; la cocina no ve las de hoy', async () => {
    const cajero = await llamar('get', '/promociones', laFonda.encabezados.cajero);
    const mesero = await llamar('post', '/promociones', laFonda.encabezados.mesero, {});
    const cocina = await llamar('get', '/promociones/hoy', laFonda.encabezados.cocina);

    expect(cajero.status).toBe(403);
    expect(mesero.status).toBe(403);
    expect(cocina.status).toBe(403);
  });

  it('el mesero trae las de hoy con sus días y su franja, para mostrarlas en el menú', async () => {
    const horaFeliz = {
      productoId: ids.hamburguesa,
      nombre: 'Hora feliz del menú',
      tipo: 'descuento',
      porcentaje: '20',
      diasSemana: [5, 6],
      horaDesde: '17:00',
      horaHasta: '19:00',
    };
    const id = await crearPromocion(horaFeliz);

    const res = await llamar('get', '/promociones/hoy', laFonda.encabezados.mesero);

    expect(res.status).toBe(200);
    expect(res.body.find((/** @type {any} */ p) => p.id === id)).toMatchObject({
      productoId: ids.hamburguesa,
      tipo: 'descuento',
      porcentaje: '20.00',
      desde: null,
      hasta: null,
      diasSemana: [5, 6],
      horaDesde: '17:00',
      horaHasta: '19:00',
    });
    await pausar(id, horaFeliz);
  });

  it('el plan Restaurante no las trae', async () => {
    const enRestaurante = await crearNegocioDePrueba('634000002', { plan: 'restaurante' });

    const res = await llamar('get', '/promociones', enRestaurante.encabezados.dueno);
    const reporte = await llamar(
      'get',
      '/reportes/promociones?desde=2026-12-01&hasta=2026-12-01',
      enRestaurante.encabezados.dueno,
    );

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('MODULO_NO_INCLUIDO');
    expect(reporte.status).toBe(403);
    expect(reporte.body.error.code).toBe('MODULO_NO_INCLUIDO');
  });

  it('en SuperZenda no hay hora feliz ni días de la semana', async () => {
    const superAhorro = await crearNegocioDePrueba('634000003', {
      tipoNegocio: 'supermercado',
      regimenImpuesto: 'no_responsable',
    });
    const producto = await conNegocio(superAhorro.tenantId, async (tx) => {
      const categoria = await tx.categoria.create({
        data: { tenantId: superAhorro.tenantId, nombre: 'Bebidas' },
      });
      return tx.producto.create({
        data: {
          tenantId: superAhorro.tenantId,
          categoriaId: categoria.id,
          nombre: 'Gaseosa',
          precio: '4000',
          tipoImpuesto: 'exento',
        },
      });
    });
    const base = {
      productoId: producto.id,
      nombre: 'Gaseosa',
      tipo: 'descuento',
      porcentaje: '10',
    };

    const conHora = await llamar('post', '/promociones', superAhorro.encabezados.dueno, {
      ...base,
      horaDesde: '17:00',
      horaHasta: '19:00',
    });
    const sinHora = await llamar('post', '/promociones', superAhorro.encabezados.dueno, base);

    expect(conHora.status).toBe(403);
    expect(conHora.body.error.code).toBe('NO_DISPONIBLE_EN_ESTE_NEGOCIO');
    expect(sinHora.status).toBe(201);
    expect(sinHora.body).toMatchObject({ diasSemana: [], horaDesde: null, horaHasta: null });
  });
});
