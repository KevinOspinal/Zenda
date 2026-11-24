// @ts-check
// Pruebas de los puntos por compra de SuperZenda: se ganan al cobrar a nombre de un cliente
// (por lo pagado con dinero), se usan para pagar (si alcanzan), la caja no los cuenta como plata,
// anular la venta los deshace, el historial, permisos por rol y que no existan en un restaurante
// ni sin el módulo de clientes.
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superAhorro;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let restaurante;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superEsencial;
let arroz = '';
let rosa = '';
let pedro = '';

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
 * Una venta de 2 arroces ($ 11.200) en la caja 1, pagada como se diga.
 * @param {Record<string, unknown>[]} pagos
 * @param {string} [clienteId]
 */
function vender(pagos, clienteId) {
  return llamar('post', '/ventas', superAhorro.encabezados.cajero, {
    uuidOffline: randomUUID(),
    cajaId: superAhorro.cajaId,
    items: [{ productoId: arroz, cantidad: '2' }],
    totalEsperado: '11200',
    pagos,
    ...(clienteId ? { clienteId } : {}),
  });
}

/** @param {string} clienteId */
const puntosDe = async (clienteId) =>
  (await llamar('get', `/puntos/${clienteId}`, superAhorro.encabezados.cajero)).body;

beforeAll(async () => {
  superAhorro = await crearNegocioDePrueba('628000001', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });
  restaurante = await crearNegocioDePrueba('628000002');
  superEsencial = await crearNegocioDePrueba('628000003', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
    plan: 'super_esencial',
  });
  [arroz, rosa, pedro] = await conNegocio(superAhorro.tenantId, async (tx) => {
    const { id: categoriaId } = await tx.categoria.create({
      data: { tenantId: superAhorro.tenantId, nombre: 'Mercado' },
    });
    const producto = await tx.producto.create({
      data: {
        tenantId: superAhorro.tenantId,
        categoriaId,
        nombre: 'Arroz blanco 1 kg',
        precio: '5600',
        tipoImpuesto: 'exento',
      },
    });
    /** @param {string} nombre @param {string} documento */
    const cliente = (nombre, documento) =>
      tx.cliente.create({
        data: {
          tenantId: superAhorro.tenantId,
          tipoDocumento: 'cc',
          numeroDocumento: documento,
          nombre,
        },
      });
    return [
      producto.id,
      (await cliente('Rosa Pérez', '43123456')).id,
      (await cliente('Pedro Gil', '71987654')).id,
    ];
  });
  await llamar('post', '/caja/abrir', superAhorro.encabezados.cajero, {
    montoInicial: 100000,
    cajaId: superAhorro.cajaId,
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** El resumen del turno abierto de la caja 1. */
const resumenDeLaCaja = async () =>
  (
    await request(app)
      .get('/caja/actual')
      .query({ cajaId: superAhorro.cajaId })
      .set('Authorization', superAhorro.encabezados.cajero)
  ).body.resumen;

describe('las reglas del programa', () => {
  it('apagado: no se ganan puntos ni se paga con ellos', async () => {
    const venta = await vender([{ metodo: 'efectivo', monto: '11200' }], rosa);
    expect(venta.status).toBe(201);
    expect(venta.body.puntos).toBeNull();

    const conPuntos = await vender([{ metodo: 'puntos', monto: '11200' }], rosa);
    expect(conPuntos.status).toBe(422);
    expect(conPuntos.body.error.code).toBe('PUNTOS_APAGADOS');
  });

  it('las pone la gerencia; un restaurante no tiene puntos', async () => {
    const res = await llamar('patch', '/negocios/actual', superAhorro.encabezados.dueno, {
      pesosPorPunto: '1000',
      valorDelPunto: '10',
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ pesosPorPunto: '1000', valorDelPunto: '10' });

    const cero = await llamar('patch', '/negocios/actual', superAhorro.encabezados.dueno, {
      valorDelPunto: '0',
    });
    expect(cero.status).toBe(400);

    const enRestaurante = await llamar('patch', '/negocios/actual', restaurante.encabezados.dueno, {
      pesosPorPunto: '1000',
    });
    expect(enRestaurante.status).toBe(422);
    expect(enRestaurante.body.error.code).toBe('PUNTOS_NO_APLICA');
  });
});

describe('ganar y usar puntos', () => {
  it('gana por lo pagado (hacia abajo); sin cliente no hay puntos', async () => {
    const venta = await vender([{ metodo: 'efectivo', monto: '11200' }], rosa);
    expect(venta.body.puntos).toEqual({ ganados: 11, usados: 0, saldo: 11 });

    const sinCliente = await vender([{ metodo: 'efectivo', monto: '11200' }]);
    expect(sinCliente.body.puntos).toBeNull();
  });

  it('paga con puntos si le alcanzan; eso no da puntos ni entra a la caja', async () => {
    const antes = await resumenDeLaCaja();

    // 11 puntos valen $110: el resto en efectivo ($11.090 dan 11 puntos).
    const venta = await vender(
      [
        { metodo: 'puntos', monto: '110' },
        { metodo: 'efectivo', monto: '11090' },
      ],
      rosa,
    );
    expect(venta.status).toBe(201);
    expect(venta.body.puntos).toEqual({ ganados: 11, usados: 11, saldo: 11 });

    const despues = await resumenDeLaCaja();
    expect(Number(despues.ventasPorMetodo.puntos) - Number(antes.ventasPorMetodo.puntos)).toBe(110);
    expect(Number(despues.totalVendido) - Number(antes.totalVendido)).toBe(11200);
    expect(Number(despues.totalCobrado) - Number(antes.totalCobrado)).toBe(11090);

    const noAlcanzan = await vender(
      [
        { metodo: 'puntos', monto: '200' },
        { metodo: 'efectivo', monto: '11000' },
      ],
      rosa,
    );
    expect(noAlcanzan.status).toBe(422);
    expect(noAlcanzan.body.error.code).toBe('PUNTOS_INSUFICIENTES');

    const sinCliente = await vender([{ metodo: 'puntos', monto: '11200' }]);
    expect(sinCliente.status).toBe(422);
    expect(sinCliente.body.error.code).toBe('CLIENTE_REQUERIDO');
  });

  it('anular la venta devuelve los usados y quita los ganados (sin quedar en negativo)', async () => {
    await conNegocio(superAhorro.tenantId, (tx) =>
      tx.cliente.update({ where: { id: pedro }, data: { puntos: 2000 } }),
    );
    // Toda con puntos: usa 1.120 y no gana.
    const venta = await vender([{ metodo: 'puntos', monto: '11200' }], pedro);
    expect(venta.body.puntos).toEqual({ ganados: 0, usados: 1120, saldo: 880 });

    /** @param {string} pedidoId */
    const anular = (pedidoId) =>
      llamar('post', `/pedidos/${pedidoId}/anular`, superAhorro.encabezados.administrador, {
        motivo: 'Se equivocó de cliente',
      });
    expect((await anular(venta.body.pedido.id)).status).toBe(200);
    let historial = await puntosDe(pedro);
    expect(historial.cliente.puntos).toBe(2000);
    expect(historial.movimientos[0]).toMatchObject({
      tipo: 'anulacion',
      puntos: 1120,
      saldo: 2000,
    });

    // Gana 11 y los gasta todos: al anular queda en 0, no en −11.
    const otra = await vender([{ metodo: 'efectivo', monto: '11200' }], pedro);
    expect(otra.body.puntos.saldo).toBe(2011);
    await conNegocio(superAhorro.tenantId, (tx) =>
      tx.cliente.update({ where: { id: pedro }, data: { puntos: 5 } }),
    );
    await anular(otra.body.pedido.id);
    historial = await puntosDe(pedro);
    expect(historial.cliente.puntos).toBe(0);
  });
});

describe('consultar los puntos', () => {
  it('el historial dice lo que valen y las reglas', async () => {
    const historial = await puntosDe(rosa);
    expect(historial.cliente).toMatchObject({ puntos: 11, valorEnPesos: '110.00' });
    expect(historial.reglas).toEqual({ pesosPorPunto: '1000.00', valorDelPunto: '10.00' });
    expect(historial.movimientos.map((/** @type {any} */ m) => m.tipo)).toEqual([
      'ganados',
      'usados',
      'ganados',
    ]);
  });

  it('la lista es del supervisor y la gerencia, solo de SuperZenda con clientes', async () => {
    const res = await llamar('get', '/puntos', superAhorro.encabezados.supervisor);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ enCirculacion: 11, valorEnPesos: '110.00', conPuntos: 1 });
    expect(res.body.clientes.map((/** @type {any} */ c) => c.nombre)).toEqual(['Rosa Pérez']);

    expect((await llamar('get', '/puntos', superAhorro.encabezados.cajero)).status).toBe(403);
    const enRestaurante = await llamar('get', '/puntos', restaurante.encabezados.dueno);
    expect(enRestaurante.body.error.code).toBe('NO_DISPONIBLE_EN_ESTE_NEGOCIO');
    const sinModulo = await llamar('get', '/puntos', superEsencial.encabezados.dueno);
    expect(sinModulo.body.error.code).toBe('MODULO_NO_INCLUIDO');
  });
});
