// @ts-check
// Pruebas de los negocios en la consola de Zenda (/plataforma/negocios):
// - La lista con su plan, su estado y el uso del límite de usuarios, con sus filtros.
// - La ficha, crear un negocio con su dueño, registrar pagos y armar el plan personalizado.
// - Que lo hecho desde la consola quede en la auditoría del negocio y en el historial.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import { crearCuentaZendaDePrueba, crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** @type {Awaited<ReturnType<typeof crearCuentaZendaDePrueba>>} */
let kevin;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let restaurante;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let esencial;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let pro;

/**
 * Petición a la consola con la sesión de Kevin.
 * @param {'get' | 'post' | 'patch'} metodo
 * @param {string} ruta
 * @param {Record<string, unknown>} [cuerpo]
 */
function consola(metodo, ruta, cuerpo) {
  const peticion = request(app)[metodo](ruta).set('Authorization', kevin.encabezado);
  return cuerpo ? peticion.send(cuerpo) : peticion;
}

/** @param {string} tenantId */
const ficha = (tenantId) => consola('get', `/plataforma/negocios/${tenantId}`);

beforeAll(async () => {
  kevin = await crearCuentaZendaDePrueba('negocios@zenda.test');
  // Los NIT empiezan igual para poder buscarlos juntos sin ver negocios de otras pruebas.
  restaurante = await crearNegocioDePrueba('612000001', { plan: 'restaurante' });
  esencial = await crearNegocioDePrueba('612000002', { plan: 'esencial' });
  pro = await crearNegocioDePrueba('612000003');
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('la lista de negocios', () => {
  it('trae cada negocio con su plan, su estado, sus módulos y cuántos usuarios usa', async () => {
    const res = await consola('get', '/plataforma/negocios?buscar=61200000');

    expect(res.status).toBe(200);
    const porId = new Map(res.body.negocios.map((/** @type {any} */ n) => [n.id, n]));
    expect(porId.size).toBe(3);
    // Cuentan dueño, administrador, cajero y mesero; no la cocina ni el administrador de Zenda.
    expect(porId.get(restaurante.tenantId)).toMatchObject({
      nombre: 'Negocio 612000001',
      nit: '612000001',
      suscripcion: { plan: 'restaurante', enPrueba: true, estado: 'prueba' },
      modulos: ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes'],
      maxUsuarios: 10,
      usuarios: { usados: 4, limite: 10 },
    });
    expect(porId.get(esencial.tenantId)).toMatchObject({
      modulos: [],
      usuarios: { usados: 4, limite: 3 },
    });
    // No trae la configuración del negocio (Bre-B, recibo, propina).
    expect(porId.get(restaurante.tenantId)).not.toHaveProperty('llaveBreB');
  });

  it('busca por parte del nombre o por el inicio del NIT, y filtra por estado', async () => {
    await prisma.tenant.update({ where: { id: esencial.tenantId }, data: { suspendida: true } });

    const porNombre = await consola('get', '/plataforma/negocios?buscar=negocio 612000001');
    const suspendidos = await consola(
      'get',
      '/plataforma/negocios?buscar=61200000&estado=suspendida',
    );

    expect(porNombre.body.negocios.map((/** @type {any} */ n) => n.id)).toEqual([
      restaurante.tenantId,
    ]);
    expect(suspendidos.body.negocios.map((/** @type {any} */ n) => n.id)).toEqual([
      esencial.tenantId,
    ]);
    await prisma.tenant.update({ where: { id: esencial.tenantId }, data: { suspendida: false } });
  });

  it('un estado que no existe responde 400', async () => {
    const res = await consola('get', '/plataforma/negocios?estado=moroso');

    expect(res.status).toBe(400);
  });

  it('el token de un negocio no abre la consola', async () => {
    const res = await request(app)
      .get('/plataforma/negocios')
      .set('Authorization', restaurante.encabezados.administrador_zenda);

    expect(res.status).toBe(401);
  });
});

describe('la ficha de un negocio', () => {
  it('trae sus dueños para contactarlos y la historia de su plan', async () => {
    const res = await ficha(restaurante.tenantId);

    expect(res.status).toBe(200);
    expect(res.body.duenos).toEqual([{ nombre: 'dueno 612000001', email: 'dueno@612000001.test' }]);
    expect(res.body.historialDelPlan).toEqual([]);
  });

  it('un negocio que no existe responde 404, y un id inválido, 400', async () => {
    const noExiste = await ficha('00000000-0000-4000-8000-000000000000');
    const invalido = await ficha('la-industria');

    expect(noExiste.status).toBe(404);
    expect(noExiste.body.error.code).toBe('NEGOCIO_NO_EXISTE');
    expect(invalido.status).toBe(400);
  });
});

describe('pagos y plan personalizado desde la consola', () => {
  it('registra un pago: queda al día, en su auditoría a nombre de la cuenta de Zenda y en el historial', async () => {
    const res = await consola('post', `/plataforma/negocios/${pro.tenantId}/pagos`, {
      plan: 'pro',
      cicloPago: 'mensual',
      nota: 'Nequi',
    });

    expect(res.status).toBe(200);
    expect(res.body.suscripcion).toMatchObject({ plan: 'pro', enPrueba: false, estado: 'al_dia' });
    expect(res.body.historialDelPlan[0]).toMatchObject({
      accion: 'registrar_pago_suscripcion',
      autor: { nombre: 'Zenda negocios@zenda.test', desdeLaConsola: true },
      detalle: { nota: 'Nequi' },
    });

    // El dueño lo ve en la auditoría de su negocio, con el nombre de quien lo hizo.
    const auditoria = await request(app)
      .get('/auditoria?accion=registrar_pago_suscripcion')
      .set('Authorization', pro.encabezados.dueno);
    expect(auditoria.body[0]).toMatchObject({
      usuarioId: null,
      cuentaZendaId: kevin.cuentaId,
      cuentaZenda: { nombre: 'Zenda negocios@zenda.test' },
    });

    const historial = await prisma.historialZenda.findMany({
      where: { cuentaId: kevin.cuentaId, entidadId: pro.tenantId },
    });
    expect(historial).toHaveLength(1);
    expect(historial[0]).toMatchObject({
      accion: 'registrar_pago_suscripcion',
      entidad: 'tenants',
    });
  });

  it('arma el plan personalizado: le agrega auditoría a un negocio Restaurante', async () => {
    const res = await consola('patch', `/plataforma/negocios/${restaurante.tenantId}/suscripcion`, {
      modulos: ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes', 'auditoria'],
      maxUsuarios: 5,
    });

    expect(res.status).toBe(200);
    expect(res.body.modulos).toContain('auditoria');
    expect(res.body.usuarios).toEqual({ usados: 4, limite: 5 });
    expect(res.body.suscripcion.ajustes).toMatchObject({
      modulosAgregados: ['auditoria'],
      maxUsuarios: 5,
    });

    // El negocio ya puede ver su auditoría, y ahí está el cambio.
    const auditoria = await request(app)
      .get('/auditoria?accion=cambiar_suscripcion')
      .set('Authorization', restaurante.encabezados.dueno);
    expect(auditoria.status).toBe(200);
    expect(auditoria.body[0].cuentaZenda.nombre).toBe('Zenda negocios@zenda.test');
  });

  it('las mismas reglas que en el negocio: un plan que no existe responde 422', async () => {
    const res = await consola('patch', `/plataforma/negocios/${restaurante.tenantId}/suscripcion`, {
      plan: 'platino',
    });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('PLAN_NO_EXISTE');
  });

  it('a un negocio que no existe responde 404', async () => {
    const res = await consola(
      'post',
      '/plataforma/negocios/00000000-0000-4000-8000-000000000000/pagos',
      {
        plan: 'pro',
        cicloPago: 'mensual',
      },
    );

    expect(res.status).toBe(404);
  });
});

describe('crear un negocio', () => {
  const nuevo = {
    negocio: { nombre: 'La Fonda', nit: '612000009', ciudad: 'Medellín' },
    dueno: { nombre: 'Marta Gómez', email: 'Marta@LaFonda.test', contrasena: 'Fonda-2026' },
    plan: 'esencial',
  };

  it('crea el negocio en prueba con su dueño, que ya puede ingresar', async () => {
    const res = await consola('post', '/plataforma/negocios', nuevo);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      nombre: 'La Fonda',
      nit: '612000009',
      regimenImpuesto: 'responsable_inc',
      suscripcion: { plan: 'esencial', enPrueba: true, estado: 'prueba' },
      usuarios: { usados: 1, limite: 3 },
      duenos: [{ nombre: 'Marta Gómez', email: 'marta@lafonda.test' }],
    });
    expect(res.body.historialDelPlan[0]).toMatchObject({
      accion: 'crear_negocio',
      autor: { desdeLaConsola: true },
    });

    const ingreso = await request(app)
      .post('/auth/login')
      .send({ nit: '612000009', email: 'marta@lafonda.test', password: 'Fonda-2026' });
    expect(ingreso.status).toBe(200);
    expect(ingreso.body.usuario.rol).toBe('dueno');

    // Lo creó Zenda: la cuenta de Marta no tiene rol de Zenda en el negocio.
    const cuentas = await conNegocio(res.body.id, (tx) => tx.usuario.findMany());
    expect(cuentas.map((cuenta) => cuenta.rol)).toEqual(['dueno']);
  });

  it('un NIT que ya existe responde 409', async () => {
    const res = await consola('post', '/plataforma/negocios', {
      ...nuevo,
      negocio: { ...nuevo.negocio, nit: '612000001' },
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NIT_YA_REGISTRADO');
  });

  it('con un plan archivado no crea nada', async () => {
    // Los planes no se borran entre corridas: si ya existe, se deja archivado.
    await prisma.plan.upsert({
      where: { clave: 'viejo_612' },
      update: { archivado: true },
      create: {
        clave: 'viejo_612',
        nombre: 'Viejo',
        precioMensual: 1,
        precioAnual: 10,
        archivado: true,
      },
    });

    const res = await consola('post', '/plataforma/negocios', {
      ...nuevo,
      negocio: { ...nuevo.negocio, nit: '612000010' },
      plan: 'viejo_612',
    });

    expect(res.status).toBe(422);
    expect(await prisma.tenant.findUnique({ where: { nit: '612000010' } })).toBeNull();
  });
});
