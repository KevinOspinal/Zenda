// @ts-check
// Pruebas de las devoluciones de SuperZenda:
// - Las cuentas: lo que se devuelve de una línea con promoción (el descuento repartido) y cómo
//   se reparte entre efectivo y puntos, sin que al devolver todo sobre ni falte un peso.
// - La devolución: la cajera necesita el PIN; el efectivo sale del cajón; el producto vuelve al
//   inventario (o a mermas si llegó dañado); se ajustan los puntos; no se devuelve más de lo
//   vendido, ni después de 30 días, ni dos veces la misma devolución.
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { hashearContrasena } from '../src/lib/contrasenas.js';
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import {
  parteAcumulada,
  repartoDeLaDevolucion,
  valorDeLoDevuelto,
} from '../src/modules/devoluciones/calculoDevoluciones.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();
const CONTRASENA = 'Clave-de-prueba-2026';
const PIN = '4831';

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superAhorro;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let restaurante;
let leche = '';
let arroz = '';
let clienteId = '';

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
 * Vende 3 leches (con el 3x2: $9.200) y 2 arroces ($11.200) en la caja de la cajera.
 * @param {Record<string, unknown>} [cambios]
 * @returns {Promise<{ pedidoId: string, lineaLeche: string, lineaArroz: string }>}
 */
async function vender(cambios = {}) {
  const vendida = await llamar('post', '/ventas', superAhorro.encabezados.cajero, {
    uuidOffline: randomUUID(),
    cajaId: superAhorro.cajaId,
    items: [
      { productoId: leche, cantidad: '3' },
      { productoId: arroz, cantidad: '2' },
    ],
    totalEsperado: '20400',
    pagos: [{ metodo: 'efectivo', monto: '20400', recibido: '50000' }],
    ...cambios,
  });
  expect(vendida.status).toBe(201);
  const consulta = await llamar(
    'get',
    `/devoluciones/venta/${vendida.body.pedido.id}`,
    superAhorro.encabezados.cajero,
  );
  const linea = (/** @type {string} */ nombre) =>
    consulta.body.items.find((/** @type {any} */ item) => item.nombre === nombre).id;
  return {
    pedidoId: vendida.body.pedido.id,
    lineaLeche: linea('Leche entera 1 L'),
    lineaArroz: linea('Arroz blanco 1 kg'),
  };
}

/**
 * Una devolución de la cajera, autorizada por la supervisora con su PIN.
 * @param {string} pedidoId
 * @param {{ itemId: string, cantidad: string, danado?: boolean }[]} items
 * @param {Record<string, unknown>} [cambios]
 */
function devolver(pedidoId, items, cambios = {}) {
  return llamar('post', '/devoluciones', superAhorro.encabezados.cajero, {
    pedidoId,
    cajaId: superAhorro.cajaId,
    claveIdempotencia: randomUUID(),
    motivo: 'Se llevó la leche equivocada',
    items,
    supervisorId: superAhorro.usuarios.supervisor,
    pin: PIN,
    ...cambios,
  });
}

const stockDe = async (/** @type {string} */ productoId) =>
  (
    await conNegocio(superAhorro.tenantId, (tx) =>
      tx.producto.findUniqueOrThrow({ where: { id: productoId }, select: { stock: true } }),
    )
  ).stock.toFixed(0);

const resumenDelTurno = async () =>
  (await llamar('get', `/caja/actual?cajaId=${superAhorro.cajaId}`, superAhorro.encabezados.cajero))
    .body.resumen;

beforeAll(async () => {
  superAhorro = await crearNegocioDePrueba('631000001', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });
  restaurante = await crearNegocioDePrueba('631000002');

  [leche, arroz, clienteId] = await conNegocio(superAhorro.tenantId, async (tx) => {
    // Puntos: 1 punto por cada $1.000 pagados; cada punto vale $10.
    await tx.tenant.update({
      where: { id: superAhorro.tenantId },
      data: { pesosPorPunto: '1000', valorDelPunto: '10' },
    });
    const { id: categoriaId } = await tx.categoria.create({
      data: { tenantId: superAhorro.tenantId, nombre: 'Mercado' },
    });
    /** @param {Record<string, any>} datos */
    const crear = async (datos) =>
      (
        await tx.producto.create({
          data: {
            tenantId: superAhorro.tenantId,
            categoriaId,
            tipoImpuesto: 'exento',
            controlaStock: true,
            stock: '50',
            ...datos,
          },
        })
      ).id;
    const idLeche = await crear({ nombre: 'Leche entera 1 L', precio: '4600' });
    const idArroz = await crear({ nombre: 'Arroz blanco 1 kg', precio: '5600' });
    await tx.promocion.create({
      data: {
        tenantId: superAhorro.tenantId,
        productoId: idLeche,
        nombre: 'Leche 3x2',
        tipo: 'lleve_pague',
        lleve: 3,
        pague: 2,
      },
    });
    const cliente = await tx.cliente.create({
      data: {
        tenantId: superAhorro.tenantId,
        nombre: 'Rosa Elena Pérez',
        tipoDocumento: 'cc',
        numeroDocumento: '43123456',
      },
    });
    return [idLeche, idArroz, cliente.id];
  });

  // La supervisora crea su PIN y la cajera abre la caja.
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
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('cuentas de una devolución', () => {
  // Línea de 3 leches de $4.600 con el 3x2: pagó $9.200 por las tres.
  const lineaConPromocion = { cantidad: '3', precioUnitario: '4600', descuento: '4600' };

  it('reparte el descuento de la promoción: una leche del 3x2 vale dos tercios', () => {
    const primera = valorDeLoDevuelto(lineaConPromocion, '0', '1');
    const segunda = valorDeLoDevuelto(lineaConPromocion, '1', '1');
    const tercera = valorDeLoDevuelto(lineaConPromocion, '2', '1');

    expect(primera.toFixed(0)).toBe('3067');
    expect(segunda.toFixed(0)).toBe('3066');
    expect(tercera.toFixed(0)).toBe('3067');
    // Al devolver las tres, se devuelve exactamente lo que pagó.
    expect(primera.plus(segunda).plus(tercera).toFixed(2)).toBe('9200.00');
  });

  it('lo pesado se devuelve por lo que pesó', () => {
    // 1,250 kg de tomate a $4.800: pagó $6.000; devuelve 0,5 kg.
    const linea = { cantidad: '1.250', precioUnitario: '4800', descuento: '0' };

    expect(valorDeLoDevuelto(linea, '0', '0.5').toFixed(0)).toBe('2400');
  });

  it('lo pagado con puntos vuelve en puntos y se quitan los ganados que ya no tocan', () => {
    // Venta de $10.000: $2.000 con 200 puntos y $8.000 en efectivo, con los que ganó 8 puntos.
    const venta = { total: '10000', pagadoConPuntos: '2000', puntosUsados: 200, puntosGanados: 8 };

    const mitad = repartoDeLaDevolucion(venta, '0', '5000');
    const resto = repartoDeLaDevolucion(venta, '5000', '5000');

    expect(mitad.efectivo.toFixed(0)).toBe('4000');
    expect(mitad.puntosDevueltos).toBe(100);
    expect(mitad.puntosQuitados).toBe(4);
    // Entre las dos, todo: $8.000 en efectivo, 200 puntos devueltos y 8 quitados.
    expect(mitad.efectivo.plus(resto.efectivo).toFixed(0)).toBe('8000');
    expect(mitad.puntosDevueltos + resto.puntosDevueltos).toBe(200);
    expect(mitad.puntosQuitados + resto.puntosQuitados).toBe(8);
  });

  it('la parte de todo es el total exacto', () => {
    expect(parteAcumulada('9200', '3', '3').toFixed(2)).toBe('9200.00');
    expect(parteAcumulada('100', '0', '0').toFixed(0)).toBe('0');
  });
});

describe('devolver productos', () => {
  it('muestra qué se puede devolver de la venta, con el descuento de la promoción', async () => {
    const { pedidoId } = await vender();

    const consulta = await llamar(
      'get',
      `/devoluciones/venta/${pedidoId}`,
      superAhorro.encabezados.cajero,
    );

    expect(consulta.status).toBe(200);
    expect(consulta.body.venta).toMatchObject({
      total: '20400',
      devuelto: '0.00',
      noSePuede: null,
    });
    expect(consulta.body.items[0]).toMatchObject({
      nombre: 'Leche entera 1 L',
      cantidad: '3',
      descuento: '4600',
      promocion: 'Leche 3x2',
      devuelto: '0',
    });
  });

  it('la cajera necesita el PIN; con él, el dinero sale del cajón y la leche vuelve', async () => {
    const { pedidoId, lineaLeche } = await vender();
    const antes = await resumenDelTurno();
    const stockAntes = await stockDe(leche);

    const sinPin = await devolver(pedidoId, [{ itemId: lineaLeche, cantidad: '1' }], {
      supervisorId: undefined,
      pin: undefined,
    });
    const devuelta = await devolver(pedidoId, [{ itemId: lineaLeche, cantidad: '1' }], {
      esCambio: true,
    });
    const despues = await resumenDelTurno();
    const registro = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.auditoria.findFirst({
        where: { accion: 'devolver_productos', entidadId: devuelta.body.devolucion.id },
      }),
    );

    expect(sinPin.status).toBe(422);
    expect(sinPin.body.error.code).toBe('PIN_REQUERIDO');
    expect(devuelta.status).toBe(201);
    expect(devuelta.body.devolucion).toMatchObject({
      valor: '3067',
      efectivo: '3067',
      esCambio: true,
      autorizadaPor: { id: superAhorro.usuarios.supervisor },
      items: [{ cantidad: '1', valor: '3067', danado: false }],
    });
    expect(Number(despues.efectivoEsperado)).toBe(Number(antes.efectivoEsperado) - 3067);
    // Lo vendido es neto (resta lo devuelto); lo cobrado sigue siendo la suma de los pagos.
    expect(Number(despues.totalVendido)).toBe(Number(antes.totalVendido) - 3067);
    expect(despues.totalCobrado).toBe(antes.totalCobrado);
    expect(despues.devoluciones.cantidad).toBe(antes.devoluciones.cantidad + 1);
    expect(Number(await stockDe(leche))).toBe(Number(stockAntes) + 1);
    expect(registro?.detalle).toMatchObject({
      valor: '3067.00',
      autorizadoPor: { id: superAhorro.usuarios.supervisor },
    });
  });

  it('si la misma devolución llega dos veces, el dinero no sale dos veces', async () => {
    const { pedidoId, lineaArroz } = await vender();
    const clave = randomUUID();

    const primera = await devolver(pedidoId, [{ itemId: lineaArroz, cantidad: '1' }], {
      claveIdempotencia: clave,
    });
    const otraVez = await devolver(pedidoId, [{ itemId: lineaArroz, cantidad: '1' }], {
      claveIdempotencia: clave,
    });

    expect(primera.status).toBe(201);
    expect(otraVez.status).toBe(200);
    expect(otraVez.body.repetida).toBe(true);
    expect(otraVez.body.devolucion.numero).toBe(primera.body.devolucion.numero);
  });

  it('no devuelve más de lo vendido, ni decimales de lo que se vende por unidades', async () => {
    const { pedidoId, lineaLeche } = await vender();
    await devolver(pedidoId, [{ itemId: lineaLeche, cantidad: '2' }]);

    const deMas = await devolver(pedidoId, [{ itemId: lineaLeche, cantidad: '2' }]);
    const conDecimales = await devolver(pedidoId, [{ itemId: lineaLeche, cantidad: '0.5' }]);
    const ultima = await devolver(pedidoId, [{ itemId: lineaLeche, cantidad: '1' }]);
    const consulta = await llamar(
      'get',
      `/devoluciones/venta/${pedidoId}`,
      superAhorro.encabezados.cajero,
    );

    expect(deMas.status).toBe(422);
    expect(deMas.body.error.code).toBe('MAS_DE_LO_VENDIDO');
    expect(conDecimales.body.error.code).toBe('CANTIDAD_INVALIDA');
    // Las 3 leches del 3x2: 6.133 + 3.067 = 9.200, lo que pagó.
    expect(ultima.body.devolucion.valor).toBe('3067');
    expect(consulta.body.venta.devuelto).toBe('9200.00');
  });

  it('lo que llegó dañado no vuelve a la venta: sale como merma', async () => {
    const { pedidoId, lineaArroz } = await vender();
    const stockAntes = await stockDe(arroz);

    const devuelta = await devolver(pedidoId, [
      { itemId: lineaArroz, cantidad: '1', danado: true },
    ]);
    const merma = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.movimientoInventario.findFirst({
        where: { productoId: arroz, tipo: 'merma' },
        orderBy: { fecha: 'desc' },
      }),
    );

    expect(devuelta.status).toBe(201);
    expect(await stockDe(arroz)).toBe(stockAntes);
    expect(merma).toMatchObject({ causaMerma: 'danado' });
    expect(merma?.motivo).toContain('llegó dañado');
  });

  it('al cliente se le quitan los puntos que ganó con lo devuelto', async () => {
    // $20.400 con 1 punto por $1.000: gana 20 puntos.
    const { pedidoId, lineaArroz } = await vender({ clienteId });
    const puntos = async () =>
      (
        await conNegocio(superAhorro.tenantId, (tx) =>
          tx.cliente.findUniqueOrThrow({ where: { id: clienteId }, select: { puntos: true } }),
        )
      ).puntos;
    const antes = await puntos();

    // Devuelve un arroz de $5.600: 20 × 5.600 / 20.400 = 5,49 → 5 puntos.
    const devuelta = await devolver(pedidoId, [{ itemId: lineaArroz, cantidad: '1' }]);

    expect(devuelta.body.devolucion.puntosQuitados).toBe(5);
    expect(await puntos()).toBe(antes - 5);
  });

  it('una venta con devoluciones ya no se anula', async () => {
    const { pedidoId, lineaArroz } = await vender();
    await devolver(pedidoId, [{ itemId: lineaArroz, cantidad: '1' }]);

    const anulada = await llamar(
      'post',
      `/pedidos/${pedidoId}/anular`,
      superAhorro.encabezados.supervisor,
      { motivo: 'Prueba' },
    );

    expect(anulada.status).toBe(409);
    expect(anulada.body.error.code).toBe('VENTA_CON_DEVOLUCIONES');
  });

  it('después de 30 días ya no se devuelve', async () => {
    const { pedidoId, lineaArroz } = await vender();
    await conNegocio(superAhorro.tenantId, (tx) =>
      tx.pedido.update({
        where: { id: pedidoId },
        data: { cerradoEn: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) },
      }),
    );

    const tarde = await devolver(pedidoId, [{ itemId: lineaArroz, cantidad: '1' }]);

    expect(tarde.status).toBe(409);
    expect(tarde.body.error.code).toBe('PLAZO_VENCIDO');
  });

  it('el comprobante se puede traer otra vez; un restaurante no tiene devoluciones', async () => {
    const { pedidoId, lineaArroz } = await vender();
    const devuelta = await devolver(pedidoId, [{ itemId: lineaArroz, cantidad: '1' }]);

    const comprobante = await llamar(
      'get',
      `/devoluciones/${devuelta.body.devolucion.id}`,
      superAhorro.encabezados.cajero,
    );
    const enElRestaurante = await llamar(
      'get',
      `/devoluciones/venta/${pedidoId}`,
      restaurante.encabezados.cajero,
    );

    expect(comprobante.status).toBe(200);
    expect(comprobante.body).toMatchObject({
      numero: devuelta.body.devolucion.numero,
      pedido: { id: pedidoId },
      encabezado: { nombre: 'Negocio 631000001' },
    });
    expect(enElRestaurante.status).toBe(403);
  });
});

describe('reportes con devoluciones', () => {
  /** Los cuatro reportes de hoy, como los ve el dueño. */
  async function reportesDeHoy() {
    const [resumen, productos, metodos, margen] = await Promise.all(
      ['resumen', 'por-producto', 'por-metodo-pago', 'margen'].map(
        async (reporte) =>
          (await llamar('get', `/reportes/${reporte}`, superAhorro.encabezados.dueno)).body,
      ),
    );
    return { resumen, productos, metodos, margen };
  }
  /** @param {any} reportes */
  const leche = (reportes) =>
    reportes.productos.productos.find((/** @type {any} */ p) => p.producto === 'Leche entera 1 L');
  /** @param {any} reportes */
  const efectivo = (reportes) =>
    Number(reportes.metodos.metodos.find((/** @type {any} */ m) => m.metodo === 'efectivo').total);

  it('las ventas son netas: lo devuelto resta en el resumen, los productos, los pagos y el margen', async () => {
    const { pedidoId, lineaLeche } = await vender();
    const antes = await reportesDeHoy();

    const devuelta = await devolver(pedidoId, [{ itemId: lineaLeche, cantidad: '1' }]);
    const despues = await reportesDeHoy();
    const sumaDe = (/** @type {any[]} */ filas) =>
      filas.reduce((total, fila) => total + Number(fila.total), 0);

    expect(devuelta.status).toBe(201);
    // Resumen: el total baja lo que valía la leche (sin impuesto: el producto es exento); el
    // número de ventas y lo cobrado no cambian.
    expect(Number(despues.resumen.total)).toBe(Number(antes.resumen.total) - 3067);
    expect(Number(despues.resumen.subtotal)).toBe(Number(antes.resumen.subtotal) - 3067);
    expect(despues.resumen.impuestos).toBe(antes.resumen.impuestos);
    expect(despues.resumen.ventasBrutas).toBe(antes.resumen.ventasBrutas);
    expect(despues.resumen.ventas).toBe(antes.resumen.ventas);
    expect(despues.resumen.devoluciones.cantidad).toBe(antes.resumen.devoluciones.cantidad + 1);
    expect(sumaDe(despues.resumen.porDia)).toBe(Number(despues.resumen.total));
    expect(sumaDe(despues.resumen.porHora)).toBe(Number(despues.resumen.total));
    // Productos, pagos y margen.
    expect(Number(leche(despues).cantidad)).toBe(Number(leche(antes).cantidad) - 1);
    expect(Number(leche(despues).total)).toBe(Number(leche(antes).total) - 3067);
    expect(efectivo(despues)).toBe(efectivo(antes) - 3067);
    expect(Number(despues.metodos.total)).toBe(Number(antes.metodos.total) - 3067);
    expect(Number(despues.margen.ventas)).toBe(Number(antes.margen.ventas) - 3067);
  });
});
