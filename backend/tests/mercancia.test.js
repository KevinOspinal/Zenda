// @ts-check
// Pruebas de proveedores, compras e inventario de SuperZenda (fase S4):
// - Proveedores con su plazo y lo que se les debe; solo la gerencia, solo en supermercados y
//   con el módulo de inventario.
// - Compras: suben las existencias y el costo, no se duplican, a crédito quedan por pagar y se
//   pagan con abonos que no pasan del saldo.
// - El kardex: cada movimiento con su saldo, su costo y quién lo hizo.
// - Mermas y conteos, con la auditoría (también en un restaurante).
// - El margen: la venta sin impuesto menos el costo que tenía el producto al venderse.
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { hoyEnColombia, sumarDias } from '../src/lib/fechas.js';
import { conNegocio } from '../src/lib/negocio.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superAhorro;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let otroSuper;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superPequeno;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let restaurante;

/** Productos de El Ahorro. */
const producto = { arroz: '', gaseosa: '', recarga: '', deOtroSuper: '' };
let proveedorId = '';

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
 * Una compra de El Ahorro al proveedor de la prueba.
 * @param {Record<string, unknown>} datos
 */
function comprar(datos) {
  return llamar('post', '/compras', superAhorro.encabezados.dueno, {
    claveIdempotencia: randomUUID(),
    proveedorId,
    formaPago: 'contado',
    ...datos,
  });
}

/**
 * Lee un producto de El Ahorro directo de la base.
 * @param {string} id
 */
function leerProducto(id) {
  return conNegocio(superAhorro.tenantId, (tx) =>
    tx.producto.findUniqueOrThrow({ where: { id }, select: { stock: true, costo: true } }),
  );
}

/**
 * El último registro de la auditoría de El Ahorro con esa acción.
 * @param {string} accion
 */
function ultimaAuditoria(accion) {
  return conNegocio(superAhorro.tenantId, (tx) =>
    tx.auditoria.findFirst({ where: { accion }, orderBy: { fecha: 'desc' } }),
  );
}

beforeAll(async () => {
  superAhorro = await crearNegocioDePrueba('620000001', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });
  otroSuper = await crearNegocioDePrueba('620000002', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });
  // Un supermercado al que Zenda le quitó el inventario de su plan (todos los planes lo traen).
  superPequeno = await crearNegocioDePrueba('620000003', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
    plan: 'super_esencial',
  });
  await prisma.tenant.update({
    where: { id: superPequeno.tenantId },
    data: { modulosQuitados: ['inventario'] },
  });
  restaurante = await crearNegocioDePrueba('620000004');

  await conNegocio(superAhorro.tenantId, async (tx) => {
    const { tenantId } = superAhorro;
    const categoria = await tx.categoria.create({ data: { tenantId, nombre: 'Granos' } });
    const crear = (/** @type {Record<string, unknown>} */ datos) =>
      tx.producto.create({
        data: { tenantId, categoriaId: categoria.id, tipoImpuesto: 'exento', ...datos },
        select: { id: true },
      });
    producto.arroz = (
      await crear({ nombre: 'Arroz 500 g', precio: '5200', controlaStock: true })
    ).id;
    producto.gaseosa = (
      await crear({ nombre: 'Gaseosa 400 ml', precio: '3000', controlaStock: true, costo: '2000' })
    ).id;
    // Una recarga no se cuenta en el inventario.
    producto.recarga = (await crear({ nombre: 'Recarga celular', precio: '10000' })).id;
  });
  await conNegocio(otroSuper.tenantId, async (tx) => {
    const categoria = await tx.categoria.create({
      data: { tenantId: otroSuper.tenantId, nombre: 'Granos' },
    });
    const creado = await tx.producto.create({
      data: {
        tenantId: otroSuper.tenantId,
        categoriaId: categoria.id,
        nombre: 'Arroz del otro',
        precio: '5000',
        tipoImpuesto: 'exento',
        controlaStock: true,
      },
    });
    producto.deOtroSuper = creado.id;
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('proveedores', () => {
  it('la gerencia los crea con su plazo; el nombre no se repite', async () => {
    const creado = await llamar('post', '/proveedores', superAhorro.encabezados.dueno, {
      nombre: 'Distribuidora El Trigal',
      nit: '900123456-7',
      plazoDias: 30,
    });
    expect(creado.status).toBe(201);
    expect(creado.body).toMatchObject({ nombre: 'Distribuidora El Trigal', plazoDias: 30 });
    proveedorId = creado.body.id;

    const repetido = await llamar('post', '/proveedores', superAhorro.encabezados.administrador, {
      nombre: 'Distribuidora El Trigal',
    });
    expect(repetido.status).toBe(409);
    expect(repetido.body.error.code).toBe('PROVEEDOR_YA_EXISTE');

    const nitMalo = await llamar('post', '/proveedores', superAhorro.encabezados.dueno, {
      nombre: 'Otro',
      nit: '900.123.456',
    });
    expect(nitMalo.status).toBe(400);
  });

  it('no los ven el supervisor ni el cajero, ni un restaurante, ni un plan sin inventario', async () => {
    const supervisor = await llamar('get', '/proveedores', superAhorro.encabezados.supervisor);
    const cajero = await llamar('get', '/proveedores', superAhorro.encabezados.cajero);
    const deRestaurante = await llamar('get', '/proveedores', restaurante.encabezados.dueno);
    const sinModulo = await llamar('get', '/proveedores', superPequeno.encabezados.dueno);
    expect([supervisor.status, cajero.status]).toEqual([403, 403]);
    expect(deRestaurante.body.error.code).toBe('NO_DISPONIBLE_EN_ESTE_NEGOCIO');
    expect(sinModulo.body.error.code).toBe('MODULO_NO_INCLUIDO');
  });

  it('otro supermercado no los ve ni los edita', async () => {
    const lista = await llamar('get', '/proveedores', otroSuper.encabezados.dueno);
    expect(lista.body).toEqual([]);
    const editar = await llamar(
      'patch',
      `/proveedores/${proveedorId}`,
      otroSuper.encabezados.dueno,
      {
        plazoDias: 0,
      },
    );
    expect(editar.status).toBe(404);
    expect(editar.body.error.code).toBe('PROVEEDOR_NO_ENCONTRADO');
  });
});

describe('una compra de contado', () => {
  it('sube las existencias y el costo, y avisa lo que no controla inventario', async () => {
    const respuesta = await comprar({
      numeroFactura: 'FE-100',
      items: [
        { productoId: producto.arroz, cantidad: '100', costoUnitario: '4200' },
        { productoId: producto.gaseosa, cantidad: 48, costoUnitario: '2000' },
        { productoId: producto.recarga, cantidad: 1, costoUnitario: '9500' },
      ],
    });
    expect(respuesta.status).toBe(201);
    const { compra, repetida, sinInventario, costosCambiados } = respuesta.body;
    expect(repetida).toBe(false);
    // 100 × 4.200 + 48 × 2.000 + 9.500
    expect(compra).toMatchObject({
      total: '525500',
      saldo: '0',
      formaPago: 'contado',
      venceEl: null,
      estado: 'pagada',
      diasParaVencer: null,
    });
    expect(compra).not.toHaveProperty('claveIdempotencia');
    expect(compra.items).toHaveLength(3);
    expect(sinInventario).toEqual([{ productoId: producto.recarga, nombre: 'Recarga celular' }]);
    // La gaseosa ya costaba $ 2.000: no cambió.
    expect(costosCambiados).toEqual([
      expect.objectContaining({
        nombre: 'Arroz 500 g',
        costoAnterior: null,
        costoNuevo: '4200.00',
      }),
      expect.objectContaining({ nombre: 'Recarga celular', costoNuevo: '9500.00' }),
    ]);

    const arroz = await leerProducto(producto.arroz);
    const gaseosa = await leerProducto(producto.gaseosa);
    const recarga = await leerProducto(producto.recarga);
    expect([arroz.stock.toString(), arroz.costo?.toString()]).toEqual(['100', '4200']);
    expect(gaseosa.stock.toString()).toBe('48');
    expect([recarga.stock.toString(), recarga.costo?.toString()]).toEqual(['0', '9500']);

    const auditoria = await ultimaAuditoria('crear_compra');
    expect(auditoria?.detalle).toMatchObject({
      proveedor: 'Distribuidora El Trigal',
      total: '525500.00',
      productos: 3,
      costosCambiados: 2,
    });
  });

  it('si el envío se repite, devuelve la misma compra sin volver a sumar', async () => {
    const datos = {
      claveIdempotencia: randomUUID(),
      items: [{ productoId: producto.gaseosa, cantidad: 12, costoUnitario: '2100' }],
    };
    const primera = await comprar(datos);
    const segunda = await comprar(datos);
    expect([primera.status, segunda.status]).toEqual([201, 200]);
    expect(segunda.body.repetida).toBe(true);
    expect(segunda.body.compra.id).toBe(primera.body.compra.id);
    expect((await leerProducto(producto.gaseosa)).stock.toString()).toBe('60');
  });

  it('una bonificación a $ 0 suma existencias pero no cambia el costo', async () => {
    const respuesta = await comprar({
      items: [
        { productoId: producto.gaseosa, cantidad: 6, costoUnitario: '0' },
        { productoId: producto.arroz, cantidad: 1, costoUnitario: '4200' },
      ],
    });
    expect(respuesta.status).toBe(201);
    expect(respuesta.body.costosCambiados).toEqual([]);
    const gaseosa = await leerProducto(producto.gaseosa);
    expect([gaseosa.stock.toString(), gaseosa.costo?.toString()]).toEqual(['66', '2100']);
  });

  it('rechaza una compra mal hecha', async () => {
    const sinValor = await comprar({
      items: [{ productoId: producto.gaseosa, cantidad: 1, costoUnitario: '0' }],
    });
    const repetido = await comprar({
      items: [
        { productoId: producto.arroz, cantidad: 1, costoUnitario: '1' },
        { productoId: producto.arroz, cantidad: 2, costoUnitario: '1' },
      ],
    });
    const contadoConFecha = await comprar({
      venceEl: '2026-12-31',
      items: [{ productoId: producto.arroz, cantidad: 1, costoUnitario: '1' }],
    });
    const deOtro = await comprar({
      items: [{ productoId: producto.deOtroSuper, cantidad: 1, costoUnitario: '1' }],
    });
    expect(sinValor.body.error.code).toBe('COMPRA_SIN_VALOR');
    expect([repetido.status, contadoConFecha.status]).toEqual([400, 400]);
    expect(deOtro.status).toBe(404);
    expect(deOtro.body.error.code).toBe('PRODUCTO_NO_ENCONTRADO');
    // Nada de eso movió el inventario.
    expect((await leerProducto(producto.arroz)).stock.toString()).toBe('101');
  });

  it('no se le compra a un proveedor desactivado', async () => {
    const otro = await llamar('post', '/proveedores', superAhorro.encabezados.dueno, {
      nombre: 'Lácteos del Valle',
    });
    await llamar('patch', `/proveedores/${otro.body.id}`, superAhorro.encabezados.dueno, {
      activo: false,
    });
    const respuesta = await comprar({
      proveedorId: otro.body.id,
      items: [{ productoId: producto.arroz, cantidad: 1, costoUnitario: '1' }],
    });
    expect(respuesta.status).toBe(422);
    expect(respuesta.body.error.code).toBe('PROVEEDOR_INACTIVO');
  });
});

describe('una compra a crédito', () => {
  let compraId = '';

  it('vence a los días de plazo del proveedor y queda por pagar', async () => {
    const respuesta = await comprar({
      formaPago: 'credito',
      numeroFactura: 'FE-200',
      items: [{ productoId: producto.arroz, cantidad: 10, costoUnitario: '4300' }],
    });
    expect(respuesta.status).toBe(201);
    compraId = respuesta.body.compra.id;
    expect(respuesta.body.compra).toMatchObject({
      total: '43000',
      saldo: '43000',
      venceEl: sumarDias(hoyEnColombia(), 30),
      estado: 'por_pagar',
      diasParaVencer: 30,
    });

    const porPagar = await llamar('get', '/compras/por-pagar', superAhorro.encabezados.dueno);
    expect(porPagar.body).toMatchObject({ porPagar: '43000.00', vencido: '0.00' });
    expect(porPagar.body.compras.map((/** @type {any} */ c) => c.id)).toEqual([compraId]);

    const proveedores = await llamar(
      'get',
      '/proveedores?activo=true',
      superAhorro.encabezados.dueno,
    );
    expect(proveedores.body).toEqual([
      expect.objectContaining({
        nombre: 'Distribuidora El Trigal',
        porPagar: '43000.00',
        comprasPorPagar: 1,
        proximoVencimiento: sumarDias(hoyEnColombia(), 30),
      }),
    ]);
  });

  it('con una fecha ya pasada, queda vencida', async () => {
    const respuesta = await comprar({
      formaPago: 'credito',
      venceEl: sumarDias(hoyEnColombia(), -2),
      items: [{ productoId: producto.arroz, cantidad: 1, costoUnitario: '4300' }],
    });
    expect(respuesta.body.compra).toMatchObject({ estado: 'vencida', diasParaVencer: -2 });
    const porPagar = await llamar('get', '/compras/por-pagar', superAhorro.encabezados.dueno);
    // La vencida sale primero.
    expect(porPagar.body).toMatchObject({ porPagar: '47300.00', vencido: '4300.00' });
    expect(porPagar.body.compras[0].id).toBe(respuesta.body.compra.id);
  });

  it('se paga con abonos que no pasan del saldo', async () => {
    const abono = await llamar(
      'post',
      `/compras/${compraId}/pagos`,
      superAhorro.encabezados.dueno,
      {
        monto: '30000',
        metodo: 'transferencia',
        nota: 'Abono',
      },
    );
    expect(abono.status).toBe(201);
    expect(abono.body).toMatchObject({ saldo: '13000', estado: 'por_pagar' });
    expect(abono.body.pagos).toEqual([
      expect.objectContaining({ monto: '30000', metodo: 'transferencia' }),
    ]);

    const demasiado = await llamar(
      'post',
      `/compras/${compraId}/pagos`,
      superAhorro.encabezados.dueno,
      { monto: '13000.01', metodo: 'efectivo' },
    );
    expect(demasiado.status).toBe(422);
    expect(demasiado.body.error.code).toBe('PAGO_MAYOR_AL_SALDO');

    const resto = await llamar(
      'post',
      `/compras/${compraId}/pagos`,
      superAhorro.encabezados.dueno,
      {
        monto: '13000',
        metodo: 'efectivo',
      },
    );
    expect(resto.body).toMatchObject({ saldo: '0', estado: 'pagada', diasParaVencer: null });

    const otraVez = await llamar(
      'post',
      `/compras/${compraId}/pagos`,
      superAhorro.encabezados.dueno,
      { monto: '1', metodo: 'efectivo' },
    );
    expect(otraVez.status).toBe(409);
    expect(otraVez.body.error.code).toBe('COMPRA_PAGADA');

    const auditoria = await ultimaAuditoria('pagar_proveedor');
    expect(auditoria?.detalle).toMatchObject({ saldoAnterior: '13000.00', saldoNuevo: '0.00' });
  });

  it('dos abonos al mismo tiempo no pasan del saldo', async () => {
    const compra = await comprar({
      formaPago: 'credito',
      items: [{ productoId: producto.arroz, cantidad: 2, costoUnitario: '4300' }],
    });
    const id = compra.body.compra.id;
    const pagos = await Promise.all(
      [1, 2].map(() =>
        llamar('post', `/compras/${id}/pagos`, superAhorro.encabezados.dueno, {
          monto: '5000',
          metodo: 'efectivo',
        }),
      ),
    );
    expect(pagos.map((pago) => pago.status).sort()).toEqual([201, 422]);
    const detalle = await llamar('get', `/compras/${id}`, superAhorro.encabezados.dueno);
    expect(detalle.body.saldo).toBe('3600');
  });

  it('la lista se filtra por proveedor y por lo que se debe; otro negocio no la ve', async () => {
    const porPagar = await llamar('get', '/compras?porPagar=true', superAhorro.encabezados.dueno);
    const pagadas = await llamar('get', '/compras?porPagar=false', superAhorro.encabezados.dueno);
    expect(porPagar.body.every((/** @type {any} */ c) => c.saldo !== '0')).toBe(true);
    expect(pagadas.body.every((/** @type {any} */ c) => c.estado === 'pagada')).toBe(true);
    expect(pagadas.body[0]).toMatchObject({ proveedor: { nombre: 'Distribuidora El Trigal' } });

    const delOtro = await llamar('get', '/compras', otroSuper.encabezados.dueno);
    const detalleAjeno = await llamar('get', `/compras/${compraId}`, otroSuper.encabezados.dueno);
    expect(delOtro.body).toEqual([]);
    expect(detalleAjeno.status).toBe(404);
  });
});

describe('el kardex', () => {
  it('cada movimiento trae su saldo, su costo, quién lo hizo y de dónde vino', async () => {
    // Una venta de 3 arroces en la caja.
    await llamar('post', '/caja/abrir', superAhorro.encabezados.cajero, {
      montoInicial: 0,
      cajaId: superAhorro.cajaId,
    });
    const venta = await llamar('post', '/ventas', superAhorro.encabezados.cajero, {
      uuidOffline: randomUUID(),
      cajaId: superAhorro.cajaId,
      items: [{ productoId: producto.arroz, cantidad: '3' }],
      totalEsperado: '15600',
      pagos: [{ metodo: 'efectivo', monto: '15600' }],
    });
    expect(venta.status).toBe(201);

    const kardex = await llamar(
      'get',
      `/inventario/${producto.arroz}/kardex`,
      superAhorro.encabezados.administrador,
    );
    expect(kardex.status).toBe(200);
    // 100 + 1 + 10 + 1 + 2 de las compras, menos los 3 vendidos.
    expect(kardex.body.producto).toMatchObject({ nombre: 'Arroz 500 g', stock: '111' });
    const [ultimo, ...anteriores] = kardex.body.movimientos;
    expect(ultimo).toMatchObject({
      tipo: 'venta',
      cantidad: '-3',
      saldo: '111',
      costoUnitario: '4300',
      pedidoId: venta.body.pedido.id,
      usuario: { id: superAhorro.usuarios.cajero },
    });
    const primeraCompra = anteriores.at(-1);
    expect(primeraCompra).toMatchObject({
      tipo: 'compra',
      cantidad: '100',
      saldo: '100',
      costoUnitario: '4200',
      usuario: { id: superAhorro.usuarios.dueno },
      compra: { numeroFactura: 'FE-100', proveedor: { nombre: 'Distribuidora El Trigal' } },
    });

    // La venta guardó el costo del momento, para el margen.
    const item = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.itemPedido.findFirstOrThrow({ where: { pedidoId: venta.body.pedido.id } }),
    );
    expect(item.costoUnitario?.toString()).toBe('4300');
  });

  it('los movimientos que ve el cajero no traen el costo', async () => {
    const movimientos = await llamar(
      'get',
      `/inventario/${producto.arroz}/movimientos`,
      superAhorro.encabezados.cajero,
    );
    expect(movimientos.status).toBe(200);
    expect(movimientos.body[0]).toMatchObject({ tipo: 'venta', saldo: '111' });
    expect(movimientos.body[0]).not.toHaveProperty('costoUnitario');
  });

  it('lo ve solo la gerencia, y de un producto del negocio', async () => {
    const cajero = await llamar(
      'get',
      `/inventario/${producto.arroz}/kardex`,
      superAhorro.encabezados.cajero,
    );
    const ajeno = await llamar(
      'get',
      `/inventario/${producto.arroz}/kardex`,
      otroSuper.encabezados.dueno,
    );
    expect(cajero.status).toBe(403);
    expect(ajeno.status).toBe(404);
  });
});

describe('mermas', () => {
  it('sacan del inventario con su causa y quedan en la auditoría con su valor', async () => {
    const respuesta = await llamar(
      'post',
      '/inventario/mermas',
      superAhorro.encabezados.supervisor,
      {
        productoId: producto.arroz,
        cantidad: 2,
        causa: 'danado',
        nota: 'Bolsas rotas',
      },
    );
    expect(respuesta.status).toBe(201);
    expect(respuesta.body).toMatchObject({ nombre: 'Arroz 500 g', stock: '109' });

    const auditoria = await ultimaAuditoria('registrar_merma');
    expect(auditoria?.detalle).toMatchObject({
      causa: 'danado',
      valor: '8600.00',
      stockAnterior: '111',
      stockNuevo: '109',
    });
    expect(auditoria?.usuarioId).toBe(superAhorro.usuarios.supervisor);

    const kardex = await llamar(
      'get',
      `/inventario/${producto.arroz}/kardex`,
      superAhorro.encabezados.dueno,
    );
    expect(kardex.body.movimientos[0]).toMatchObject({
      tipo: 'merma',
      cantidad: '-2',
      causaMerma: 'danado',
      motivo: 'Bolsas rotas',
    });
  });

  it('"otro" pide explicación; un producto sin inventario no tiene mermas', async () => {
    const sinNota = await llamar('post', '/inventario/mermas', superAhorro.encabezados.dueno, {
      productoId: producto.arroz,
      cantidad: 1,
      causa: 'otro',
    });
    const sinInventario = await llamar(
      'post',
      '/inventario/mermas',
      superAhorro.encabezados.dueno,
      {
        productoId: producto.recarga,
        cantidad: 1,
        causa: 'vencido',
      },
    );
    expect(sinNota.status).toBe(400);
    expect(sinInventario.body.error.code).toBe('PRODUCTO_SIN_INVENTARIO');
  });

  it('el cajero no las registra, y un negocio no toca los productos de otro', async () => {
    const merma = { productoId: producto.arroz, cantidad: 1, causa: 'vencido' };
    const cajero = await llamar(
      'post',
      '/inventario/mermas',
      superAhorro.encabezados.cajero,
      merma,
    );
    const deRestaurante = await llamar(
      'post',
      '/inventario/mermas',
      restaurante.encabezados.dueno,
      merma,
    );
    expect(cajero.status).toBe(403);
    expect(deRestaurante.status).toBe(404);
  });
});

describe('conteos', () => {
  it('ajustan solo lo que no coincide y quedan en la auditoría', async () => {
    const respuesta = await llamar(
      'post',
      '/inventario/conteos',
      superAhorro.encabezados.supervisor,
      {
        nota: 'Góndola de granos',
        items: [
          { productoId: producto.arroz, contado: '105' },
          { productoId: producto.gaseosa, contado: 66 },
        ],
      },
    );
    expect(respuesta.status).toBe(201);
    expect(respuesta.body).toEqual({
      contados: 2,
      ajustados: 1,
      items: [
        expect.objectContaining({
          nombre: 'Arroz 500 g',
          antes: '109',
          contado: '105',
          diferencia: '-4',
        }),
        expect.objectContaining({
          nombre: 'Gaseosa 400 ml',
          antes: '66',
          contado: '66',
          diferencia: '0',
        }),
      ],
    });
    expect((await leerProducto(producto.arroz)).stock.toString()).toBe('105');

    const movimientos = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.movimientoInventario.findMany({ where: { tipo: 'conteo' } }),
    );
    expect(movimientos).toHaveLength(1);
    expect(movimientos[0]).toMatchObject({ motivo: 'Góndola de granos' });
    expect(movimientos[0].saldo?.toString()).toBe('105');

    const auditoria = await ultimaAuditoria('contar_inventario');
    expect(auditoria?.detalle).toMatchObject({
      productos: 2,
      ajustados: 1,
      diferencias: [{ producto: 'Arroz 500 g', antes: '109', contado: '105', diferencia: '-4' }],
    });
  });

  it('todos los productos deben controlar inventario y no repetirse', async () => {
    const conRecarga = await llamar('post', '/inventario/conteos', superAhorro.encabezados.dueno, {
      items: [
        { productoId: producto.arroz, contado: 1 },
        { productoId: producto.recarga, contado: 1 },
      ],
    });
    const repetido = await llamar('post', '/inventario/conteos', superAhorro.encabezados.dueno, {
      items: [
        { productoId: producto.arroz, contado: 1 },
        { productoId: producto.arroz, contado: 2 },
      ],
    });
    expect(conRecarga.status).toBe(422);
    expect(conRecarga.body.error.message).toContain('Recarga celular');
    expect(repetido.status).toBe(400);
    // Nada cambió.
    expect((await leerProducto(producto.arroz)).stock.toString()).toBe('105');
  });
});

describe('mermas y conteos en un restaurante', () => {
  let corona = '';

  beforeAll(async () => {
    corona = await conNegocio(restaurante.tenantId, async (tx) => {
      const { tenantId } = restaurante;
      const categoria = await tx.categoria.create({ data: { tenantId, nombre: 'Cervezas' } });
      const creado = await tx.producto.create({
        data: {
          tenantId,
          categoriaId: categoria.id,
          nombre: 'Corona',
          precio: '9000',
          tipoImpuesto: 'impoconsumo',
          controlaStock: true,
          stock: '24',
        },
      });
      return creado.id;
    });
  });

  /** El stock de la Corona, directo de la base. */
  const stockDeLaCorona = async () =>
    (
      await conNegocio(restaurante.tenantId, (tx) =>
        tx.producto.findUniqueOrThrow({ where: { id: corona }, select: { stock: true } }),
      )
    ).stock.toString();

  it('el dueño registra la botella que se rompió', async () => {
    const res = await llamar('post', '/inventario/mermas', restaurante.encabezados.dueno, {
      productoId: corona,
      cantidad: 1,
      causa: 'danado',
      nota: 'Botella rota',
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ nombre: 'Corona', stock: '23' });
  });

  it('el administrador cuenta al cierre y se ajusta lo que faltó', async () => {
    const res = await llamar('post', '/inventario/conteos', restaurante.encabezados.administrador, {
      nota: 'Cierre del sábado',
      items: [{ productoId: corona, contado: 20 }],
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      contados: 1,
      ajustados: 1,
      items: [expect.objectContaining({ antes: '23', contado: '20', diferencia: '-3' })],
    });
    expect(await stockDeLaCorona()).toBe('20');
  });

  it('el cajero y el mesero no registran mermas ni conteos', async () => {
    const merma = { productoId: corona, cantidad: 1, causa: 'consumo_interno' };
    const conteo = { items: [{ productoId: corona, contado: 0 }] };
    const respuestas = await Promise.all([
      llamar('post', '/inventario/mermas', restaurante.encabezados.cajero, merma),
      llamar('post', '/inventario/mermas', restaurante.encabezados.mesero, merma),
      llamar('post', '/inventario/conteos', restaurante.encabezados.cajero, conteo),
    ]);

    expect(respuestas.map((res) => res.status)).toEqual([403, 403, 403]);
    expect(await stockDeLaCorona()).toBe('20');
  });
});

describe('el margen', () => {
  it('resta a la venta el costo que tenía el producto; lo que no tiene costo va aparte', async () => {
    // Una gaseosa que costaba $ 2.100 y una recarga sin costo cuando se vendió.
    await conNegocio(superAhorro.tenantId, (tx) =>
      tx.producto.update({ where: { id: producto.recarga }, data: { costo: null } }),
    );
    await llamar('post', '/ventas', superAhorro.encabezados.cajero, {
      uuidOffline: randomUUID(),
      cajaId: superAhorro.cajaId,
      items: [
        { productoId: producto.gaseosa, cantidad: '2' },
        { productoId: producto.recarga, cantidad: '1' },
      ],
      totalEsperado: '16000',
      pagos: [{ metodo: 'efectivo', monto: '16000' }],
    });

    const margen = await llamar('get', '/reportes/margen', superAhorro.encabezados.dueno);
    expect(margen.status).toBe(200);
    // Arroz: 3 × 5.200 − 3 × 4.300. Gaseosa: 2 × 3.000 − 2 × 2.100. Recarga: sin costo.
    expect(margen.body).toMatchObject({
      ventas: '31600.00',
      ventasConCosto: '21600.00',
      costo: '17100.00',
      margen: '4500.00',
      margenPorcentaje: '20.83',
      sinCosto: { productos: 1, ventas: '10000.00' },
    });
    expect(margen.body.productos).toEqual([
      expect.objectContaining({ producto: 'Arroz 500 g', margen: '2700.00', incompleto: false }),
      expect.objectContaining({ producto: 'Gaseosa 400 ml', margen: '1800.00' }),
      expect.objectContaining({
        producto: 'Recarga celular',
        costo: null,
        margen: null,
        margenPorcentaje: null,
        incompleto: true,
      }),
    ]);
  });

  it('es de SuperZenda y de la gerencia', async () => {
    const deRestaurante = await llamar('get', '/reportes/margen', restaurante.encabezados.dueno);
    const supervisor = await llamar('get', '/reportes/margen', superAhorro.encabezados.supervisor);
    expect(deRestaurante.body.error.code).toBe('NO_DISPONIBLE_EN_ESTE_NEGOCIO');
    expect(supervisor.status).toBe(403);
  });
});
