// @ts-check
// Pruebas de la caja rápida de SuperZenda (fase S2):
// - El rol supervisor: solo en SuperZenda; vende, cobra, maneja la caja y anula.
// - El PIN de autorización: se crea con la contraseña, no puede ser fácil, se bloquea tras
//   varios intentos y lo que autoriza queda en la auditoría.
// - Anular una venta cobrada: la cajera lo hace con el PIN de quien autoriza.
// - La venta en un paso: crea y cobra de una vez, sin duplicarse si llega dos veces, y no cobra
//   un total distinto al que vio el cliente.
// - Las etiquetas de la balanza (PLU y peso) y las teclas rápidas.
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { hashearContrasena } from '../src/lib/contrasenas.js';
import { formatearPesos } from '../src/lib/dinero.js';
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import { esPinFacilDeAdivinar } from '../src/modules/autorizaciones/autorizaciones.schemas.js';
import {
  cantidadDeLaEtiqueta,
  digitoDeControlEan13,
  leerEtiquetaDeBalanza,
} from '../src/modules/menu/etiquetasDeBalanza.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();
const CONTRASENA = 'Clave-de-prueba-2026';

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superAhorro;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let restaurante;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superSinCaja;
let arroz = '';
let tomate = '';
let bolsa = '';
let inactivo = '';

/**
 * @param {'get' | 'post' | 'patch' | 'put'} metodo
 * @param {string} ruta
 * @param {string} encabezado
 * @param {Record<string, unknown>} [cuerpo]
 */
function llamar(metodo, ruta, encabezado, cuerpo) {
  const peticion = request(app)[metodo](ruta).set('Authorization', encabezado);
  return cuerpo ? peticion.send(cuerpo) : peticion;
}

/**
 * EAN-13 completo (con su dígito de control) a partir de los 12 primeros dígitos.
 * @param {string} doce
 */
const ean13 = (doce) => `${doce}${digitoDeControlEan13(doce)}`;

/**
 * Una venta de prueba con sus pagos en efectivo.
 * @param {Record<string, unknown>} [cambios]
 */
function venta(cambios = {}) {
  return {
    uuidOffline: randomUUID(),
    cajaId: superAhorro.cajaId,
    // 2 × 5.600 + 1,25 kg × 4.800 = 11.200 + 6.000
    items: [
      { productoId: arroz, cantidad: '2' },
      { productoId: tomate, cantidad: '1.250' },
    ],
    totalEsperado: '17200',
    pagos: [{ metodo: 'efectivo', monto: '17200', recibido: '20000' }],
    ...cambios,
  };
}

/**
 * Pone una contraseña real a un usuario de prueba (los de ayudantes.js no tienen).
 * @param {import('./ayudantes.js').NegocioDePrueba} negocio
 * @param {string} usuarioId
 */
async function ponerContrasena(negocio, usuarioId) {
  const passwordHash = await hashearContrasena(CONTRASENA);
  await conNegocio(negocio.tenantId, (tx) =>
    tx.usuario.update({ where: { id: usuarioId }, data: { passwordHash } }),
  );
}

beforeAll(async () => {
  superAhorro = await crearNegocioDePrueba('617000001', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });
  restaurante = await crearNegocioDePrueba('617000002');
  superSinCaja = await crearNegocioDePrueba('617000003', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });

  [arroz, tomate, bolsa, inactivo] = await conNegocio(superAhorro.tenantId, async (tx) => {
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
            ...datos,
          },
        })
      ).id;
    return Promise.all([
      crear({
        nombre: 'Arroz blanco 1 kg',
        precio: '5600',
        controlaStock: true,
        stock: '50',
        codigos: { create: { tenantId: superAhorro.tenantId, codigo: '7709990000123' } },
      }),
      crear({
        nombre: 'Tomate chonto',
        precio: '4800',
        unidad: 'kilogramo',
        plu: '2',
        controlaStock: true,
        stock: '30',
      }),
      crear({ nombre: 'Bolsa', precio: '100', teclaRapida: true }),
      crear({ nombre: 'Pan viejo', precio: '500', teclaRapida: true, activo: false }),
    ]);
  });

  await ponerContrasena(superAhorro, superAhorro.usuarios.supervisor);
  await ponerContrasena(superAhorro, superAhorro.usuarios.administrador);
  await llamar('post', '/caja/abrir', superAhorro.encabezados.cajero, {
    montoInicial: 100000,
    cajaId: superAhorro.cajaId,
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('el rol supervisor', () => {
  it('existe solo en SuperZenda', async () => {
    const enElSuper = await llamar(
      'post',
      '/usuarios',
      superAhorro.encabezados.administrador_zenda,
      {
        nombre: 'Diana Ruiz',
        email: 'diana@617000001.test',
        rol: 'supervisor',
        contrasena: CONTRASENA,
      },
    );
    const enElRestaurante = await llamar(
      'post',
      '/usuarios',
      restaurante.encabezados.administrador_zenda,
      {
        nombre: 'Diana Ruiz',
        email: 'diana@617000002.test',
        rol: 'supervisor',
        contrasena: CONTRASENA,
      },
    );

    expect(enElSuper.status).toBe(201);
    expect(enElRestaurante.status).toBe(422);
    expect(enElRestaurante.body.error.code).toBe('ROL_NO_DISPONIBLE');
  });

  it('ve la caja y puede anular una venta, como en las cajas de un supermercado', async () => {
    const caja = await llamar(
      'get',
      `/caja/actual?cajaId=${superAhorro.cajaId}`,
      superAhorro.encabezados.supervisor,
    );
    const vendida = await llamar('post', '/ventas', superAhorro.encabezados.supervisor, venta());
    const anulada = await llamar(
      'post',
      `/pedidos/${vendida.body.pedido.id}/anular`,
      superAhorro.encabezados.supervisor,
      { motivo: 'El cliente se arrepintió' },
    );

    expect(caja.status).toBe(200);
    expect(vendida.status).toBe(201);
    expect(anulada.status).toBe(200);
    expect(anulada.body.estado).toBe('anulado');
  });
});

describe('PIN de autorización', () => {
  it('se crea con la contraseña y el perfil dice que ya lo tiene', async () => {
    const antes = await llamar('get', '/auth/yo', superAhorro.encabezados.supervisor);
    const sinContrasena = await llamar(
      'put',
      '/autorizaciones/pin',
      superAhorro.encabezados.supervisor,
      {
        contrasena: 'otra-cosa',
        pin: '4831',
      },
    );
    const guardado = await llamar(
      'put',
      '/autorizaciones/pin',
      superAhorro.encabezados.supervisor,
      {
        contrasena: CONTRASENA,
        pin: '4831',
      },
    );
    const despues = await llamar('get', '/auth/yo', superAhorro.encabezados.supervisor);
    const registro = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.auditoria.findFirst({
        where: { accion: 'cambiar_pin', usuarioId: superAhorro.usuarios.supervisor },
      }),
    );

    expect(antes.body.usuario.tienePin).toBe(false);
    expect(sinContrasena.status).toBe(401);
    expect(sinContrasena.body.error.code).toBe('CONTRASENA_INCORRECTA');
    expect(guardado.status).toBe(204);
    expect(despues.body.usuario.tienePin).toBe(true);
    expect(registro?.detalle).toEqual({ primeraVez: true });
  });

  it('no acepta PIN fáciles de adivinar, ni que se lo ponga un cajero o un restaurante', async () => {
    const facil = await llamar(
      'put',
      '/autorizaciones/pin',
      superAhorro.encabezados.administrador,
      {
        contrasena: CONTRASENA,
        pin: '1234',
      },
    );
    const cajero = await llamar('put', '/autorizaciones/pin', superAhorro.encabezados.cajero, {
      contrasena: CONTRASENA,
      pin: '4831',
    });
    const enRestaurante = await llamar(
      'put',
      '/autorizaciones/pin',
      restaurante.encabezados.dueno,
      {
        contrasena: CONTRASENA,
        pin: '4831',
      },
    );

    expect(facil.status).toBe(400);
    expect(cajero.status).toBe(403);
    expect(enRestaurante.status).toBe(403);
    expect(enRestaurante.body.error.code).toBe('NO_DISPONIBLE_EN_ESTE_NEGOCIO');
  });

  it('reconoce los PIN fáciles: todos iguales o seguidos', () => {
    expect(['0000', '1234', '98765', '012345', '777777'].every(esPinFacilDeAdivinar)).toBe(true);
    expect(['4831', '1357', '2468', '1123', '9087'].some(esPinFacilDeAdivinar)).toBe(false);
  });
});

describe('autorizaciones en la caja', () => {
  const quitarArroz = () => ({
    accion: 'quitar_producto',
    productos: [{ productoId: arroz, cantidad: '1' }],
  });

  it('la caja ve quién autoriza: solo quienes ya tienen PIN', async () => {
    const respuesta = await llamar(
      'get',
      '/autorizaciones/quienes-autorizan',
      superAhorro.encabezados.cajero,
    );

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([
      { id: superAhorro.usuarios.supervisor, nombre: 'supervisor 617000001', rol: 'supervisor' },
    ]);
  });

  it('un cajero necesita el PIN; con el correcto queda en la auditoría quién autorizó', async () => {
    const sinPin = await llamar(
      'post',
      '/autorizaciones',
      superAhorro.encabezados.cajero,
      quitarArroz(),
    );
    const conPin = await llamar('post', '/autorizaciones', superAhorro.encabezados.cajero, {
      ...quitarArroz(),
      supervisorId: superAhorro.usuarios.supervisor,
      pin: '4831',
    });
    const registro = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.auditoria.findFirst({
        where: { accion: 'quitar_producto_de_venta', usuarioId: superAhorro.usuarios.cajero },
      }),
    );

    expect(sinPin.status).toBe(422);
    expect(sinPin.body.error.code).toBe('PIN_REQUERIDO');
    expect(conPin.status).toBe(200);
    expect(conPin.body.autorizadoPor).toEqual({
      id: superAhorro.usuarios.supervisor,
      nombre: 'supervisor 617000001',
    });
    expect(registro?.detalle).toEqual({
      autorizadoPor: { id: superAhorro.usuarios.supervisor, nombre: 'supervisor 617000001' },
      productos: [{ nombre: 'Arroz blanco 1 kg', cantidad: '1', valor: '5600.00' }],
      total: '5600.00',
    });
  });

  it('el supervisor autoriza lo suyo sin escribir su PIN', async () => {
    const respuesta = await llamar('post', '/autorizaciones', superAhorro.encabezados.supervisor, {
      accion: 'cancelar_venta',
      productos: [
        { productoId: arroz, cantidad: '2' },
        { productoId: tomate, cantidad: '0.500' },
      ],
    });

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.autorizadoPor.id).toBe(superAhorro.usuarios.supervisor);
  });

  it('tras 5 PIN equivocados se bloquea, aunque después llegue el correcto', async () => {
    // El administrador crea su PIN para esta prueba (así no bloquea al supervisor).
    await llamar('put', '/autorizaciones/pin', superAhorro.encabezados.administrador, {
      contrasena: CONTRASENA,
      pin: '5072',
    });
    const conPin = (/** @type {string} */ pin) =>
      llamar('post', '/autorizaciones', superAhorro.encabezados.cajero, {
        ...quitarArroz(),
        supervisorId: superAhorro.usuarios.administrador,
        pin,
      });

    const primero = await conPin('1111');
    for (let intento = 2; intento <= 4; intento += 1) await conPin('1111');
    const quinto = await conPin('1111');
    const correcto = await conPin('5072');

    expect(primero.status).toBe(422);
    expect(primero.body.error.message).toBe('El PIN no es correcto. Quedan 4 intentos.');
    expect(quinto.status).toBe(423);
    expect(quinto.body.error.code).toBe('PIN_BLOQUEADO');
    expect(correcto.status).toBe(423);
  });

  it('no autoriza alguien sin PIN ni un cajero', async () => {
    const dueno = await llamar('post', '/autorizaciones', superAhorro.encabezados.cajero, {
      ...quitarArroz(),
      supervisorId: superAhorro.usuarios.dueno,
      pin: '4831',
    });
    const cajero = await llamar('post', '/autorizaciones', superAhorro.encabezados.cajero, {
      ...quitarArroz(),
      supervisorId: superAhorro.usuarios.cajero,
      pin: '4831',
    });

    expect(dueno.status).toBe(404);
    expect(cajero.status).toBe(404);
    expect(cajero.body.error.code).toBe('AUTORIZADOR_NO_ENCONTRADO');
  });
});

describe('anular una venta cobrada', () => {
  /** Ventas de estas pruebas: al final se anulan las que queden, para no mover el inventario. */
  const vendidas = /** @type {string[]} */ ([]);

  afterAll(async () => {
    for (const pedidoId of vendidas) {
      await llamar('post', `/pedidos/${pedidoId}/anular`, superAhorro.encabezados.supervisor, {
        motivo: 'Limpieza de la prueba',
      });
    }
  });

  /** Vende con la cajera y devuelve el id del pedido. */
  async function venderConLaCajera() {
    const vendida = await llamar('post', '/ventas', superAhorro.encabezados.cajero, venta());
    expect(vendida.status).toBe(201);
    vendidas.push(vendida.body.pedido.id);
    return /** @type {string} */ (vendida.body.pedido.id);
  }

  /** @param {string} pedidoId */
  const anular = (pedidoId, /** @type {Record<string, unknown>} */ credenciales = {}) =>
    llamar('post', `/pedidos/${pedidoId}/anular`, superAhorro.encabezados.cajero, {
      motivo: 'Se cobró dos veces',
      ...credenciales,
    });

  const stockDelArroz = async () =>
    (
      await conNegocio(superAhorro.tenantId, (tx) =>
        tx.producto.findUniqueOrThrow({ where: { id: arroz }, select: { stock: true } }),
      )
    ).stock.toFixed(0);

  it('la cajera necesita el PIN de quien autoriza; uno equivocado no anula', async () => {
    const pedidoId = await venderConLaCajera();

    const sinPin = await anular(pedidoId);
    const conPinEquivocado = await anular(pedidoId, {
      supervisorId: superAhorro.usuarios.supervisor,
      pin: '9999',
    });
    const pedido = await llamar('get', `/pedidos/${pedidoId}`, superAhorro.encabezados.cajero);

    expect(sinPin.status).toBe(422);
    expect(sinPin.body.error.code).toBe('PIN_REQUERIDO');
    expect(conPinEquivocado.status).toBe(422);
    expect(conPinEquivocado.body.error.code).toBe('PIN_INCORRECTO');
    expect(pedido.body.estado).toBe('pagado');
  });

  it('con el PIN correcto anula, devuelve el inventario y queda quién autorizó', async () => {
    const pedidoId = await venderConLaCajera();
    const stockAntes = await stockDelArroz();

    const anulada = await anular(pedidoId, {
      supervisorId: superAhorro.usuarios.supervisor,
      pin: '4831',
    });
    const registro = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.auditoria.findFirst({ where: { accion: 'anular_venta', entidadId: pedidoId } }),
    );

    expect(anulada.status).toBe(200);
    expect(anulada.body.estado).toBe('anulado');
    expect(Number(await stockDelArroz())).toBe(Number(stockAntes) + 2);
    expect(registro).toMatchObject({
      usuarioId: superAhorro.usuarios.cajero,
      detalle: {
        motivo: 'Se cobró dos veces',
        estadoAnterior: 'pagado',
        total: '17200.00',
        autorizadoPor: { id: superAhorro.usuarios.supervisor, nombre: 'supervisor 617000001' },
      },
    });
  });

  it('el PIN solo se envía junto con quien autoriza', async () => {
    const pedidoId = await venderConLaCajera();

    const soloPin = await anular(pedidoId, { pin: '4831' });

    expect(soloPin.status).toBe(400);
  });

  it('la lista de recibos dice si la venta se anuló y si su turno sigue abierto', async () => {
    const pedidoId = await venderConLaCajera();
    await anular(pedidoId, { supervisorId: superAhorro.usuarios.supervisor, pin: '4831' });

    const recibos = await llamar('get', '/recibos', superAhorro.encabezados.cajero);
    const delPedido = recibos.body.find(
      (/** @type {any} */ recibo) => recibo.pedidoId === pedidoId,
    );

    expect(delPedido.pedido).toMatchObject({ estado: 'anulado', turno: { cerradoEn: null } });
  });
});

describe('venta en un paso', () => {
  it('crea y cobra la venta, da el cambio y descuenta el inventario', async () => {
    const respuesta = await llamar('post', '/ventas', superAhorro.encabezados.cajero, venta());
    const [arrozDespues, tomateDespues] = await conNegocio(superAhorro.tenantId, (tx) =>
      Promise.all([
        tx.producto.findUniqueOrThrow({ where: { id: arroz } }),
        tx.producto.findUniqueOrThrow({ where: { id: tomate } }),
      ]),
    );

    expect(respuesta.status).toBe(201);
    expect(respuesta.body.repetida).toBe(false);
    expect(respuesta.body.cambio).toBe('2800.00');
    const { pedido } = respuesta.body;
    expect(pedido.estado).toBe('pagado');
    expect(pedido.tipo).toBe('mostrador');
    expect(pedido.total).toBe('17200');
    expect(pedido.enviadoACocinaEn).toBeNull();
    expect(
      pedido.items.map((/** @type {any} */ item) => [item.producto.nombre, item.cantidad]),
    ).toEqual([
      ['Arroz blanco 1 kg', '2'],
      ['Tomate chonto', '1.25'],
    ]);
    expect(pedido.items.every((/** @type {any} */ item) => item.estadoCocina === 'entregado')).toBe(
      true,
    );
    // Descuenta lo de esta venta (y lo de la anterior, que se anuló y lo devolvió).
    expect(arrozDespues.stock.toFixed(0)).toBe('48');
    expect(tomateDespues.stock.toFixed(2)).toBe('28.75');
  });

  it('si la misma venta llega dos veces, no se cobra otra vez', async () => {
    const datos = venta();
    const primera = await llamar('post', '/ventas', superAhorro.encabezados.cajero, datos);
    const segunda = await llamar('post', '/ventas', superAhorro.encabezados.cajero, datos);
    const cuantas = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.pedido.count({ where: { uuidOffline: datos.uuidOffline } }),
    );

    expect(primera.status).toBe(201);
    expect(segunda.status).toBe(200);
    expect(segunda.body.repetida).toBe(true);
    expect(segunda.body.pedido.id).toBe(primera.body.pedido.id);
    expect(segunda.body.cambio).toBe('2800.00');
    expect(cuantas).toBe(1);
  });

  it('una venta hecha sin internet llega después con su hora real y queda marcada', async () => {
    const vendidaEn = new Date(Date.now() - 2 * 3_600_000);
    const datos = venta({ vendidaEn: vendidaEn.toISOString() });
    const primera = await llamar('post', '/ventas', superAhorro.encabezados.cajero, datos);
    const segunda = await llamar('post', '/ventas', superAhorro.encabezados.cajero, datos);
    const guardada = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.pedido.findFirstOrThrow({ where: { uuidOffline: datos.uuidOffline } }),
    );

    expect(primera.status).toBe(201);
    expect(segunda.status).toBe(200);
    expect(guardada.sinConexion).toBe(true);
    // Cuenta en la hora en que se vendió, no en la que llegó.
    expect(guardada.cerradoEn?.toISOString()).toBe(vendidaEn.toISOString());
    expect(guardada.abiertoEn.toISOString()).toBe(vendidaEn.toISOString());
  });

  it('una venta sin conexión no puede venir del futuro ni de hace más de 72 horas', async () => {
    const futura = venta({ vendidaEn: new Date(Date.now() + 3_600_000).toISOString() });
    const vieja = venta({ vendidaEn: new Date(Date.now() - 73 * 3_600_000).toISOString() });
    const [conFutura, conVieja] = await Promise.all([
      llamar('post', '/ventas', superAhorro.encabezados.cajero, futura),
      llamar('post', '/ventas', superAhorro.encabezados.cajero, vieja),
    ]);

    expect(conFutura.status).toBe(400);
    expect(conFutura.body.error.message).toContain('futuro');
    expect(conVieja.status).toBe(400);
    expect(conVieja.body.error.message).toContain('72 horas');
  });

  it('no cobra un total distinto al que vio el cliente, y no deja la venta a medias', async () => {
    const datos = venta({
      totalEsperado: '16000',
      pagos: [{ metodo: 'efectivo', monto: '16000' }],
    });
    const respuesta = await llamar('post', '/ventas', superAhorro.encabezados.cajero, datos);
    const cuantas = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.pedido.count({ where: { uuidOffline: datos.uuidOffline } }),
    );

    expect(respuesta.status).toBe(409);
    expect(respuesta.body.error.code).toBe('TOTAL_CAMBIO');
    expect(respuesta.body.error.message).toContain('el total ahora es $ 17.200');
    expect(cuantas).toBe(0);
  });

  it('lo que se vende por unidades no lleva decimales; lo inactivo no se vende', async () => {
    const decimales = await llamar(
      'post',
      '/ventas',
      superAhorro.encabezados.cajero,
      venta({
        items: [{ productoId: arroz, cantidad: '1.5' }],
        totalEsperado: '8400',
        pagos: [{ metodo: 'tarjeta', monto: '8400' }],
      }),
    );
    const sinVenta = await llamar(
      'post',
      '/ventas',
      superAhorro.encabezados.cajero,
      venta({
        items: [{ productoId: inactivo, cantidad: '1' }],
        totalEsperado: '500',
        pagos: [{ metodo: 'efectivo', monto: '500' }],
      }),
    );

    expect(decimales.status).toBe(422);
    expect(decimales.body.error.code).toBe('CANTIDAD_INVALIDA');
    expect(sinVenta.status).toBe(422);
    expect(sinVenta.body.error.code).toBe('PRODUCTO_INACTIVO');
  });

  it('necesita la caja abierta, y es solo de SuperZenda', async () => {
    const sinCaja = await llamar(
      'post',
      '/ventas',
      superSinCaja.encabezados.cajero,
      venta({ cajaId: superSinCaja.cajaId }),
    );
    const enRestaurante = await llamar('post', '/ventas', restaurante.encabezados.cajero, venta());

    expect(sinCaja.status).toBe(409);
    expect(sinCaja.body.error.code).toBe('CAJA_CERRADA');
    expect(enRestaurante.status).toBe(403);
  });
});

describe('etiquetas de la balanza', () => {
  it('lee el PLU y el peso de la etiqueta', async () => {
    // 20 · PLU 00002 · 01250 g
    const respuesta = await llamar(
      'get',
      `/productos/codigo/${ean13('200000201250')}`,
      superAhorro.encabezados.cajero,
    );

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.id).toBe(tomate);
    expect(respuesta.body.cantidadEtiqueta).toBe('1.250');
  });

  it('usa los dígitos del PLU que configuró el negocio', async () => {
    const cambio = await llamar('patch', '/negocios/actual', superAhorro.encabezados.dueno, {
      balanzaDigitosPlu: 4,
    });
    // 200 · PLU 0002 · 00750 g
    const respuesta = await llamar(
      'get',
      `/productos/codigo/${ean13('200000200750')}`,
      superAhorro.encabezados.cajero,
    );
    await llamar('patch', '/negocios/actual', superAhorro.encabezados.dueno, {
      balanzaDigitosPlu: 5,
    });

    expect(cambio.status).toBe(200);
    expect(cambio.body.balanzaDigitosPlu).toBe(4);
    expect(respuesta.body.id).toBe(tomate);
    expect(respuesta.body.cantidadEtiqueta).toBe('0.750');
  });

  it('una etiqueta mal leída o un código exacto no se toman por etiqueta', async () => {
    const malLeida = await llamar(
      'get',
      '/productos/codigo/2000002012500',
      superAhorro.encabezados.cajero,
    );
    const exacto = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.codigoBarras.create({
        data: { tenantId: superAhorro.tenantId, productoId: arroz, codigo: ean13('200000201250') },
      }),
    );
    const porCodigo = await llamar(
      'get',
      `/productos/codigo/${exacto.codigo}`,
      superAhorro.encabezados.cajero,
    );
    await conNegocio(superAhorro.tenantId, (tx) =>
      tx.codigoBarras.delete({ where: { id: exacto.id } }),
    );

    expect(malLeida.status).toBe(404);
    expect(porCodigo.body.id).toBe(arroz);
    expect(porCodigo.body.cantidadEtiqueta).toBeUndefined();
  });

  it('un restaurante no configura la balanza', async () => {
    const respuesta = await llamar('patch', '/negocios/actual', restaurante.encabezados.dueno, {
      balanzaDigitosPlu: 4,
    });

    expect(respuesta.status).toBe(422);
    expect(respuesta.body.error.code).toBe('BALANZA_NO_APLICA');
  });

  it('calcula la cantidad en la unidad del producto', () => {
    expect(leerEtiquetaDeBalanza('7709990000123', 5)).toBeNull();
    expect(leerEtiquetaDeBalanza(ean13('201234500999'), 5)).toEqual({ plu: '12345', gramos: 999 });
    expect(leerEtiquetaDeBalanza(ean13('212345600999'), 6)).toEqual({ plu: '123456', gramos: 999 });
    expect(cantidadDeLaEtiqueta(1250, 'kilogramo')).toBe('1.250');
    expect(cantidadDeLaEtiqueta(1250, 'gramo')).toBe('1250.000');
    expect(cantidadDeLaEtiqueta(454, 'libra')).toBe('1.001');
    expect(cantidadDeLaEtiqueta(1250, 'unidad')).toBeNull();
    expect(cantidadDeLaEtiqueta(0, 'kilogramo')).toBeNull();
  });
});

describe('teclas rápidas', () => {
  it('trae los productos activos marcados para la caja', async () => {
    const respuesta = await llamar(
      'get',
      '/productos/teclas-rapidas',
      superAhorro.encabezados.cajero,
    );

    expect(respuesta.status).toBe(200);
    expect(respuesta.body.map((/** @type {any} */ producto) => producto.id)).toEqual([bolsa]);
    expect(respuesta.body[0]).not.toHaveProperty('costo');
  });

  it('se marca desde el producto', async () => {
    const respuesta = await llamar(
      'patch',
      `/productos/${arroz}`,
      superAhorro.encabezados.administrador,
      {
        teclaRapida: true,
      },
    );
    const teclas = await llamar('get', '/productos/teclas-rapidas', superAhorro.encabezados.cajero);
    await llamar('patch', `/productos/${arroz}`, superAhorro.encabezados.administrador, {
      teclaRapida: false,
    });

    expect(respuesta.body.teclaRapida).toBe(true);
    expect(teclas.body.map((/** @type {any} */ producto) => producto.nombre)).toEqual([
      'Arroz blanco 1 kg',
      'Bolsa',
    ]);
  });
});

describe('formato de pesos en los mensajes', () => {
  it('escribe los pesos como en Colombia', () => {
    expect(formatearPesos('17200')).toBe('$ 17.200');
    expect(formatearPesos('1234567.5')).toBe('$ 1.234.567,50');
    expect(formatearPesos('0')).toBe('$ 0');
    expect(formatearPesos('-500')).toBe('-$ 500');
  });
});
