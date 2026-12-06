// @ts-check
// Pruebas de varias cajas, retiros y egresos de SuperZenda (fase S3):
// - Las cajas físicas: crearlas, renombrarlas y desactivarlas dentro del límite del plan.
// - Un turno por caja: varias cajas venden al mismo tiempo y cada una cierra con su arqueo. Un
//   cajero solo usa la caja que él abrió.
// - Retiros, egresos y abrir el cajón: restan del efectivo esperado, los autoriza un supervisor
//   con su PIN si los hace un cajero, y quedan en la auditoría.
// - Los restaurantes siguen con una sola caja.
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { hashearContrasena } from '../src/lib/contrasenas.js';
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import { firmarTokenAcceso } from '../src/lib/tokens.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();
const PIN_DEL_SUPERVISOR = '4825';

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superAhorro;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superPequeno;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let restaurante;
/** La segunda cajera de El Ahorro (los negocios de prueba traen un cajero). */
let otraCajera = { id: '', encabezado: '' };
let caja1 = '';
let caja2 = '';
let leche = '';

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
 * Una venta de 2 leches ($8.400) en efectivo, en la caja indicada.
 * @param {string} cajaId
 */
function venta(cajaId) {
  return {
    uuidOffline: randomUUID(),
    cajaId,
    items: [{ productoId: leche, cantidad: '2' }],
    totalEsperado: '8400',
    pagos: [{ metodo: 'efectivo', monto: '8400', recibido: '10000' }],
  };
}

/**
 * El turno abierto de una caja como lo ve el supervisor.
 * @param {string} cajaId
 */
function turnoDe(cajaId) {
  return llamar('get', `/caja/actual?cajaId=${cajaId}`, superAhorro.encabezados.supervisor);
}

beforeAll(async () => {
  superAhorro = await crearNegocioDePrueba('618000001', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });
  // Super Esencial: hasta 2 cajas.
  superPequeno = await crearNegocioDePrueba('618000002', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
    plan: 'super_esencial',
  });
  restaurante = await crearNegocioDePrueba('618000003');
  caja1 = /** @type {string} */ (superAhorro.cajaId);

  // La segunda cajera, el PIN del supervisor y un producto para vender.
  const pinHash = await hashearContrasena(PIN_DEL_SUPERVISOR);
  await conNegocio(superAhorro.tenantId, async (tx) => {
    const cajera = await tx.usuario.create({
      data: {
        tenantId: superAhorro.tenantId,
        nombre: 'Laura Gómez',
        email: 'laura@618000001.test',
        passwordHash: 'sin-contrasena',
        rol: 'cajero',
      },
    });
    otraCajera = {
      id: cajera.id,
      encabezado: `Bearer ${firmarTokenAcceso({
        usuarioId: cajera.id,
        tenantId: superAhorro.tenantId,
        rol: 'cajero',
      })}`,
    };
    await tx.usuario.update({ where: { id: superAhorro.usuarios.supervisor }, data: { pinHash } });
    const categoria = await tx.categoria.create({
      data: { tenantId: superAhorro.tenantId, nombre: 'Lácteos' },
    });
    const producto = await tx.producto.create({
      data: {
        tenantId: superAhorro.tenantId,
        categoriaId: categoria.id,
        nombre: 'Leche entera 1 L',
        precio: '4200',
        tipoImpuesto: 'exento',
      },
    });
    leche = producto.id;
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('las cajas del supermercado', () => {
  it('todos las ven, con cuántas permite el plan; solo el administrador las crea', async () => {
    const delCajero = await llamar('get', '/cajas', superAhorro.encabezados.cajero);
    const creada = await llamar('post', '/cajas', superAhorro.encabezados.administrador, {
      nombre: 'Caja 2',
    });
    const delCajeroCrea = await llamar('post', '/cajas', superAhorro.encabezados.cajero, {
      nombre: 'Caja 9',
    });
    const repetida = await llamar('post', '/cajas', superAhorro.encabezados.dueno, {
      nombre: 'Caja 2',
    });

    expect(delCajero.status).toBe(200);
    // Super Pro: hasta 8 cajas.
    expect(delCajero.body).toMatchObject({ limite: 8, activas: 1 });
    expect(delCajero.body.cajas).toEqual([
      expect.objectContaining({ id: caja1, nombre: 'Caja 1', activa: true, turno: null }),
    ]);
    expect(creada.status).toBe(201);
    // Sin orden, queda de última.
    expect(creada.body).toMatchObject({ nombre: 'Caja 2', activa: true, orden: 1 });
    expect(delCajeroCrea.status).toBe(403);
    expect(repetida.status).toBe(409);
    expect(repetida.body.error.code).toBe('CAJA_YA_EXISTE');
    caja2 = creada.body.id;
  });

  it('el plan limita las cajas activas; una desactivada no cuenta', async () => {
    const admin = superPequeno.encabezados.administrador;
    // Super Esencial trae 1 caja: la "Caja 1" con la que empieza todo supermercado.
    const { body } = await llamar('get', '/cajas', admin);
    const primera = body.cajas.find((/** @type {any} */ caja) => caja.nombre === 'Caja 1');

    const segunda = await llamar('post', '/cajas', admin, { nombre: 'Caja 2' });
    const desactivada = await llamar('patch', `/cajas/${primera.id}`, admin, { activa: false });
    const segundaYa = await llamar('post', '/cajas', admin, { nombre: 'Caja 2' });
    const reactivada = await llamar('patch', `/cajas/${primera.id}`, admin, { activa: true });

    expect(segunda.status).toBe(422);
    expect(segunda.body.error).toEqual({
      code: 'LIMITE_DE_CAJAS',
      message: 'Tu plan permite 1 caja. Desactiva una o habla con Zenda para ampliar el plan',
    });
    expect(desactivada.status).toBe(200);
    expect(desactivada.body.activa).toBe(false);
    expect(segundaYa.status).toBe(201);
    expect(reactivada.status).toBe(422);
    expect(reactivada.body.error.code).toBe('LIMITE_DE_CAJAS');
  });

  it('Zenda le puede dar más cajas que las del plan (una caja adicional)', async () => {
    const ajuste = await llamar(
      'patch',
      '/negocios/actual/suscripcion',
      superPequeno.encabezados.administrador_zenda,
      { maxCajas: 3 },
    );
    const otra = await llamar('post', '/cajas', superPequeno.encabezados.administrador, {
      nombre: 'Caja 4',
    });
    const enUnRestaurante = await llamar(
      'patch',
      '/negocios/actual/suscripcion',
      restaurante.encabezados.administrador_zenda,
      { maxCajas: 3 },
    );

    expect(ajuste.status).toBe(200);
    expect(ajuste.body.maxCajas).toBe(3);
    expect(ajuste.body.suscripcion.ajustes.maxCajas).toBe(3);
    expect(otra.status).toBe(201);
    expect(enUnRestaurante.status).toBe(422);
    expect(enUnRestaurante.body.error.code).toBe('CAJAS_SOLO_EN_SUPERMERCADOS');
  });

  it('los planes de SuperZenda dicen cuántas cajas y cuántos usuarios traen', async () => {
    const res = await llamar('get', '/planes', superAhorro.encabezados.dueno);

    /** @param {string} campo */
    const porPlan = (campo) =>
      Object.fromEntries(
        res.body.planes.map((/** @type {any} */ plan) => [plan.clave, plan[campo]]),
      );
    expect(porPlan('maxCajas')).toMatchObject({ super_esencial: 1, super: 4, super_pro: 8 });
    // Coherentes con las cajas: unas 2,3 personas por caja abierta todo el día, más el resto.
    expect(porPlan('maxUsuarios')).toMatchObject({ super_esencial: 5, super: 15, super_pro: 30 });
  });

  it('un negocio no ve ni cambia las cajas de otro, y un restaurante no tiene cajas', async () => {
    const ajena = await llamar('patch', `/cajas/${caja1}`, superPequeno.encabezados.dueno, {
      nombre: 'Mía',
    });
    const lista = await llamar('get', '/cajas', superPequeno.encabezados.dueno);
    const enRestaurante = await llamar('get', '/cajas', restaurante.encabezados.dueno);

    expect(ajena.status).toBe(404);
    expect(ajena.body.error.code).toBe('CAJA_NO_ENCONTRADA');
    expect(lista.body.cajas.map((/** @type {any} */ caja) => caja.id)).not.toContain(caja1);
    expect(enRestaurante.status).toBe(403);
  });
});

describe('un turno por caja', () => {
  it('cada caja se abre con su cajero, y una persona no abre dos cajas', async () => {
    const sinCaja = await llamar('post', '/caja/abrir', superAhorro.encabezados.cajero, {
      montoInicial: 100000,
    });
    const primera = await llamar('post', '/caja/abrir', superAhorro.encabezados.cajero, {
      montoInicial: 100000,
      cajaId: caja1,
    });
    const otraVez = await llamar('post', '/caja/abrir', otraCajera.encabezado, {
      montoInicial: 50000,
      cajaId: caja1,
    });
    const dosCajas = await llamar('post', '/caja/abrir', superAhorro.encabezados.cajero, {
      montoInicial: 50000,
      cajaId: caja2,
    });
    const segunda = await llamar('post', '/caja/abrir', otraCajera.encabezado, {
      montoInicial: 50000,
      cajaId: caja2,
    });
    const lista = await llamar('get', '/cajas', otraCajera.encabezado);

    expect(sinCaja.status).toBe(422);
    expect(sinCaja.body.error.code).toBe('CAJA_REQUERIDA');
    expect(primera.status).toBe(201);
    expect(primera.body).toMatchObject({ cajaId: caja1, caja: { nombre: 'Caja 1' } });
    expect(otraVez.status).toBe(409);
    expect(otraVez.body.error).toEqual({
      code: 'TURNO_YA_ABIERTO',
      message: 'Caja 1 ya está abierta: la abrió cajero 618000001',
    });
    expect(dosCajas.status).toBe(409);
    expect(dosCajas.body.error.code).toBe('YA_TIENES_UNA_CAJA_ABIERTA');
    expect(segunda.status).toBe(201);
    // Las dos abiertas, sin montos.
    expect(
      lista.body.cajas.map((/** @type {any} */ caja) => caja.turno?.abiertoPor.nombre),
    ).toEqual(['cajero 618000001', 'Laura Gómez']);
    expect(JSON.stringify(lista.body)).not.toContain('100000');
  });

  it('cada caja vende en su turno y lleva su propio resumen', async () => {
    const enCaja1 = await llamar('post', '/ventas', superAhorro.encabezados.cajero, venta(caja1));
    const enCaja2 = await llamar('post', '/ventas', otraCajera.encabezado, venta(caja2));
    const otraEnCaja2 = await llamar('post', '/ventas', otraCajera.encabezado, venta(caja2));

    const turno1 = await turnoDe(caja1);
    const turno2 = await turnoDe(caja2);

    expect([enCaja1.status, enCaja2.status, otraEnCaja2.status]).toEqual([201, 201, 201]);
    expect(enCaja1.body.pedido.turnoId).toBe(turno1.body.id);
    expect(enCaja2.body.pedido.turnoId).toBe(turno2.body.id);
    expect(turno1.body.resumen).toMatchObject({ totalVendido: '8400.00', pedidos: { pagados: 1 } });
    expect(turno2.body.resumen).toMatchObject({
      totalVendido: '16800.00',
      efectivoEsperado: '66800.00',
      pedidos: { pagados: 2 },
    });
  });

  it('un cajero no usa la caja que abrió otro; el supervisor sí', async () => {
    const vender = await llamar('post', '/ventas', otraCajera.encabezado, venta(caja1));
    const ver = await llamar('get', `/caja/actual?cajaId=${caja1}`, otraCajera.encabezado);
    const cerrar = await llamar('post', '/caja/cerrar', otraCajera.encabezado, {
      montoContado: 0,
      cajaId: caja1,
    });
    const delSupervisor = await llamar('post', '/ventas', superAhorro.encabezados.supervisor, {
      ...venta(caja1),
    });

    for (const respuesta of [vender, ver, cerrar]) {
      expect(respuesta.status).toBe(403);
      expect(respuesta.body.error).toEqual({
        code: 'CAJA_DE_OTRA_PERSONA',
        message: 'Caja 1 la abrió cajero 618000001: solo esa persona o un supervisor la puede usar',
      });
    }
    expect(delSupervisor.status).toBe(201);
  });

  it('la venta dice su caja; sin ella no se vende', async () => {
    const sinCaja = /** @type {Partial<ReturnType<typeof venta>>} */ (venta(caja1));
    delete sinCaja.cajaId;

    const respuesta = await llamar('post', '/ventas', superAhorro.encabezados.cajero, sinCaja);

    expect(respuesta.status).toBe(400);
  });

  it('una caja abierta no se desactiva, y una desactivada no se abre', async () => {
    const abierta = await llamar('patch', `/cajas/${caja1}`, superAhorro.encabezados.dueno, {
      activa: false,
    });
    const nueva = await llamar('post', '/cajas', superAhorro.encabezados.dueno, {
      nombre: 'Caja 3',
    });
    await llamar('patch', `/cajas/${nueva.body.id}`, superAhorro.encabezados.dueno, {
      activa: false,
    });
    const abrirDesactivada = await llamar('post', '/caja/abrir', superAhorro.encabezados.dueno, {
      montoInicial: 0,
      cajaId: nueva.body.id,
    });

    expect(abierta.status).toBe(409);
    expect(abierta.body.error.code).toBe('CAJA_ABIERTA');
    expect(abrirDesactivada.status).toBe(409);
    expect(abrirDesactivada.body.error.code).toBe('CAJA_INACTIVA');
  });
});

describe('retiros, egresos y abrir el cajón', () => {
  it('el supervisor hace un retiro sin PIN: resta del efectivo y queda en la auditoría', async () => {
    const retiro = await llamar('post', '/caja/movimientos', superAhorro.encabezados.supervisor, {
      cajaId: caja2,
      tipo: 'retiro',
      monto: '30000',
    });
    const turno = await turnoDe(caja2);
    const auditoria = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.auditoria.findFirst({ where: { accion: 'retiro_de_caja', entidadId: retiro.body.id } }),
    );

    expect(retiro.status).toBe(201);
    expect(retiro.body).toMatchObject({
      tipo: 'retiro',
      monto: '30000',
      motivo: null,
      autorizadoPor: { id: superAhorro.usuarios.supervisor },
    });
    // 50.000 de base + 16.800 en efectivo − 30.000 del retiro.
    expect(turno.body.resumen).toMatchObject({ retiros: '30000.00', efectivoEsperado: '36800.00' });
    expect(turno.body.movimientos).toHaveLength(1);
    expect(auditoria?.detalle).toMatchObject({
      caja: { id: caja2, nombre: 'Caja 2' },
      monto: '30000.00',
      autorizadoPor: { id: superAhorro.usuarios.supervisor },
    });
  });

  it('si lo hace un cajero, necesita el PIN del supervisor', async () => {
    const egreso = { cajaId: caja2, tipo: 'egreso', monto: '6000', motivo: 'Bolsa de hielo' };

    const sinPin = await llamar('post', '/caja/movimientos', otraCajera.encabezado, egreso);
    const pinMalo = await llamar('post', '/caja/movimientos', otraCajera.encabezado, {
      ...egreso,
      supervisorId: superAhorro.usuarios.supervisor,
      pin: '9137',
    });
    const conPin = await llamar('post', '/caja/movimientos', otraCajera.encabezado, {
      ...egreso,
      supervisorId: superAhorro.usuarios.supervisor,
      pin: PIN_DEL_SUPERVISOR,
    });
    const turno = await turnoDe(caja2);

    expect(sinPin.status).toBe(422);
    expect(sinPin.body.error.code).toBe('PIN_REQUERIDO');
    expect(pinMalo.status).toBe(422);
    expect(pinMalo.body.error.code).toBe('PIN_INCORRECTO');
    expect(conPin.status).toBe(201);
    expect(conPin.body).toMatchObject({
      tipo: 'egreso',
      motivo: 'Bolsa de hielo',
      hechoPor: { id: otraCajera.id },
      autorizadoPor: { id: superAhorro.usuarios.supervisor },
    });
    expect(turno.body.resumen).toMatchObject({ egresos: '6000.00', efectivoEsperado: '30800.00' });
  });

  it('no se saca más efectivo del que debe haber, y un egreso dice en qué se gastó', async () => {
    const supervisor = superAhorro.encabezados.supervisor;

    const demasiado = await llamar('post', '/caja/movimientos', supervisor, {
      cajaId: caja2,
      tipo: 'retiro',
      monto: '30800.01',
    });
    const sinMotivo = await llamar('post', '/caja/movimientos', supervisor, {
      cajaId: caja2,
      tipo: 'egreso',
      monto: '1000',
    });
    const enCero = await llamar('post', '/caja/movimientos', supervisor, {
      cajaId: caja2,
      tipo: 'retiro',
      monto: '0',
    });

    expect(demasiado.status).toBe(422);
    expect(demasiado.body.error.code).toBe('EFECTIVO_INSUFICIENTE');
    expect(sinMotivo.status).toBe(400);
    expect(enCero.status).toBe(400);
  });

  it('abrir el cajón sin vender queda registrado, sin monto', async () => {
    const conMonto = await llamar('post', '/caja/movimientos', superAhorro.encabezados.supervisor, {
      cajaId: caja2,
      tipo: 'apertura_cajon',
      monto: '1000',
    });
    const cajon = await llamar('post', '/caja/movimientos', superAhorro.encabezados.supervisor, {
      cajaId: caja2,
      tipo: 'apertura_cajon',
      motivo: 'Cambio de billetes',
    });
    const turno = await turnoDe(caja2);

    expect(conMonto.status).toBe(400);
    expect(cajon.status).toBe(201);
    expect(cajon.body).toMatchObject({ tipo: 'apertura_cajon', monto: null });
    expect(turno.body.resumen).toMatchObject({
      aperturasDelCajon: 1,
      efectivoEsperado: '30800.00',
    });
  });

  it('cerrar una caja no cierra la otra, y su arqueo cuenta los retiros y egresos', async () => {
    const cierre = await llamar('post', '/caja/cerrar', otraCajera.encabezado, {
      montoContado: '30800',
      cajaId: caja2,
    });
    const caja1Sigue = await turnoDe(caja1);
    const despues = await llamar('post', '/caja/movimientos', superAhorro.encabezados.supervisor, {
      cajaId: caja2,
      tipo: 'apertura_cajon',
    });
    const auditoria = await conNegocio(superAhorro.tenantId, (tx) =>
      tx.auditoria.findFirst({ where: { accion: 'cerrar_caja', entidadId: cierre.body.id } }),
    );

    expect(cierre.status).toBe(200);
    expect(cierre.body.arqueo).toEqual({
      efectivoEsperado: '30800.00',
      montoContado: '30800.00',
      diferencia: '0.00',
    });
    expect(caja1Sigue.status).toBe(200);
    expect(despues.status).toBe(409);
    expect(despues.body.error.code).toBe('CAJA_CERRADA');
    expect(auditoria?.detalle).toMatchObject({
      caja: { nombre: 'Caja 2' },
      retiros: '30000.00',
      egresos: '6000.00',
    });
  });

  it('un restaurante no elige caja para mover el efectivo', async () => {
    const res = await llamar('post', '/caja/movimientos', restaurante.encabezados.cajero, {
      cajaId: caja1,
      tipo: 'apertura_cajon',
    });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('NO_DISPONIBLE_EN_ESTE_NEGOCIO');
  });
});

describe('los restaurantes siguen con una sola caja', () => {
  it('abren sin caja, y no pueden elegir una', async () => {
    const conCaja = await llamar('post', '/caja/abrir', restaurante.encabezados.cajero, {
      montoInicial: 50000,
      cajaId: caja1,
    });
    const sinCaja = await llamar('post', '/caja/abrir', restaurante.encabezados.cajero, {
      montoInicial: 50000,
    });
    const pedido = await llamar('post', '/pedidos', restaurante.encabezados.mesero, {
      tipo: 'mostrador',
    });

    expect(conCaja.status).toBe(403);
    expect(conCaja.body.error.code).toBe('NO_DISPONIBLE_EN_ESTE_NEGOCIO');
    expect(sinCaja.status).toBe(201);
    expect(sinCaja.body).toMatchObject({ cajaId: null, caja: null });
    expect(pedido.status).toBe(201);
    expect(pedido.body.turnoId).toBe(sinCaja.body.id);
  });
});
