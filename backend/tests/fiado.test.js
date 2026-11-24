// @ts-check
// Pruebas del fiado de SuperZenda: cupo por cliente, ventas fiadas (también en parte), cupo que
// no alcanza, abonos en la caja (el efectivo cuenta en el arqueo), estado de cuenta, anulación
// de una venta fiada, permisos por rol y que no exista en un restaurante ni sin el módulo.
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { formatearPesos } from '../src/lib/dinero.js';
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
const estadoDe = (clienteId) =>
  llamar('get', `/fiado/${clienteId}`, superAhorro.encabezados.cajero);

beforeAll(async () => {
  superAhorro = await crearNegocioDePrueba('627000001', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });
  restaurante = await crearNegocioDePrueba('627000002');
  superEsencial = await crearNegocioDePrueba('627000003', {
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

describe('el cupo de fiado', () => {
  it('sin cupo no se le fía, y para fiar hay que decir a quién', async () => {
    const sinCupo = await vender([{ metodo: 'fiado', monto: '11200' }], rosa);
    expect(sinCupo.status).toBe(422);
    expect(sinCupo.body.error.code).toBe('SIN_CUPO_DE_FIADO');

    const sinCliente = await vender([{ metodo: 'fiado', monto: '11200' }]);
    expect(sinCliente.status).toBe(422);
    expect(sinCliente.body.error.code).toBe('CLIENTE_REQUERIDO');
  });

  it('lo pone la gerencia (queda en la auditoría); el cajero no', async () => {
    const cajero = await llamar('patch', `/fiado/${rosa}/cupo`, superAhorro.encabezados.cajero, {
      cupo: '30000',
    });
    expect(cajero.status).toBe(403);

    const res = await llamar(
      'patch',
      `/fiado/${rosa}/cupo`,
      superAhorro.encabezados.administrador,
      {
        cupo: '30000',
      },
    );
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      cupoFiado: '30000.00',
      saldoFiado: '0.00',
      disponible: '30000.00',
    });

    const registro = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.auditoria.findFirst({ where: { accion: 'cambiar_cupo_fiado' } }),
    );
    expect(registro?.detalle).toMatchObject({
      cliente: 'Rosa Pérez',
      cupoAnterior: null,
      cupoNuevo: '30000.00',
    });
  });
});

describe('vender fiado', () => {
  it('toda o parte de la venta queda en su cuenta, hasta el cupo', async () => {
    const todo = await vender([{ metodo: 'fiado', monto: '11200' }], rosa);
    expect(todo.status).toBe(201);
    // En parte: $ 5.000 en efectivo y el resto fiado.
    const parte = await vender(
      [
        { metodo: 'efectivo', monto: '5000', recibido: '5000' },
        { metodo: 'fiado', monto: '6200' },
      ],
      rosa,
    );
    expect(parte.status).toBe(201);

    const { body } = await estadoDe(rosa);
    expect(body.cliente).toMatchObject({ saldoFiado: '17400.00', disponible: '12600.00' });
    expect(body.movimientos.map((/** @type {any} */ m) => [m.tipo, m.monto, m.saldo])).toEqual([
      ['venta', '6200', '17400'],
      ['venta', '11200', '11200'],
    ]);

    // Otra venta de $ 11.200 sí cabe ($ 12.600 libres); la siguiente ya no.
    expect((await vender([{ metodo: 'fiado', monto: '11200' }], rosa)).status).toBe(201);
    const excedido = await vender([{ metodo: 'fiado', monto: '11200' }], rosa);
    expect(excedido.status).toBe(422);
    expect(excedido.body.error).toMatchObject({
      code: 'CUPO_EXCEDIDO',
      message: expect.stringContaining(formatearPesos('1400')),
    });
  });

  it('anular una venta fiada la descuenta de lo que debe', async () => {
    const venta = await llamar('patch', `/fiado/${pedro}/cupo`, superAhorro.encabezados.dueno, {
      cupo: '50000',
    }).then(() => vender([{ metodo: 'fiado', monto: '11200' }], pedro));
    const anulada = await llamar(
      'post',
      `/pedidos/${venta.body.pedido.id}/anular`,
      superAhorro.encabezados.administrador,
      { motivo: 'Se equivocó de cliente' },
    );
    expect(anulada.status).toBe(200);
    const { body } = await estadoDe(pedro);
    expect(body.cliente.saldoFiado).toBe('0.00');
    expect(body.movimientos[0]).toMatchObject({ tipo: 'anulacion', monto: '-11200', saldo: '0' });
  });
});

describe('abonos en la caja', () => {
  it('bajan lo que debe y el efectivo cuenta en el arqueo; lo fiado no entra al cajón', async () => {
    const antes = await llamar(
      'get',
      `/caja/actual?cajaId=${superAhorro.cajaId}`,
      superAhorro.encabezados.cajero,
    );
    const res = await llamar('post', `/fiado/${rosa}/abonos`, superAhorro.encabezados.cajero, {
      cajaId: superAhorro.cajaId,
      monto: '8600',
      metodo: 'efectivo',
    });
    expect(res.status).toBe(201);
    expect(res.body.cliente).toMatchObject({ saldoFiado: '20000.00', disponible: '10000.00' });

    const despues = await llamar(
      'get',
      `/caja/actual?cajaId=${superAhorro.cajaId}`,
      superAhorro.encabezados.cajero,
    );
    const resumen = despues.body.resumen;
    expect(resumen).toMatchObject({ abonos: '8600.00', abonosEnEfectivo: '8600.00' });
    expect(Number(resumen.efectivoEsperado) - Number(antes.body.resumen.efectivoEsperado)).toBe(
      8600,
    );
    // Se vendieron $ 33.600 fiados ($ 11.200 anulados no cuentan): no son plata cobrada.
    expect(Number(resumen.totalVendido) - Number(resumen.totalCobrado)).toBe(
      Number(resumen.ventasPorMetodo.fiado),
    );

    const registro = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.auditoria.findFirst({ where: { accion: 'recibir_abono' } }),
    );
    expect(registro?.detalle).toMatchObject({
      cliente: 'Rosa Pérez',
      monto: '8600.00',
      saldoAnterior: '28600.00',
      saldoNuevo: '20000.00',
    });
  });

  it('no pasan de lo que debe, ni se reciben a quien no debe', async () => {
    const demas = await llamar('post', `/fiado/${rosa}/abonos`, superAhorro.encabezados.cajero, {
      cajaId: superAhorro.cajaId,
      monto: '20000.01',
      metodo: 'efectivo',
    });
    expect(demas.status).toBe(422);
    expect(demas.body.error.code).toBe('ABONO_MAYOR_AL_SALDO');
    const sinDeuda = await llamar(
      'post',
      `/fiado/${pedro}/abonos`,
      superAhorro.encabezados.cajero,
      {
        cajaId: superAhorro.cajaId,
        monto: '1000',
        metodo: 'efectivo',
      },
    );
    expect(sinDeuda.status).toBe(409);
    expect(sinDeuda.body.error.code).toBe('SIN_DEUDA');
  });
});

describe('quién debe', () => {
  it('la gerencia y el supervisor ven las cuentas y el total por cobrar; el cajero no', async () => {
    const res = await llamar('get', '/fiado', superAhorro.encabezados.supervisor);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ porCobrar: '20000.00', conDeuda: 1 });
    expect(res.body.clientes.map((/** @type {any} */ c) => c.nombre)).toEqual([
      'Rosa Pérez',
      'Pedro Gil',
    ]);
    expect(res.body.clientes[0].ultimoAbonoEn).not.toBeNull();

    expect((await llamar('get', '/fiado', superAhorro.encabezados.cajero)).status).toBe(403);
  });

  it('no existe en un restaurante ni en un plan sin clientes', async () => {
    const enRestaurante = await llamar('get', '/fiado', restaurante.encabezados.dueno);
    expect(enRestaurante.status).toBe(403);
    expect(enRestaurante.body.error.code).toBe('NO_DISPONIBLE_EN_ESTE_NEGOCIO');
    const sinModulo = await llamar('get', '/fiado', superEsencial.encabezados.dueno);
    expect(sinModulo.status).toBe(403);
    expect(sinModulo.body.error.code).toBe('MODULO_NO_INCLUIDO');
  });
});
