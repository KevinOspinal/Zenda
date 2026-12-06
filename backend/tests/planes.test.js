// @ts-check
// Pruebas de los planes de Zenda: el catálogo, los módulos activos de cada negocio y su plan
// personalizado (módulos agregados o quitados, límite de usuarios y precio acordado).
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { CLAVES_MODULOS, MODULOS_OPCIONALES } from '../src/config/modulos.js';
import { prisma } from '../src/lib/db.js';
import { aDecimal } from '../src/lib/dinero.js';
import { conNegocio } from '../src/lib/negocio.js';
import {
  ajustesParaTener,
  ajustesQueQuedan,
  limiteDeUsuarios,
  limpiarAjustes,
  modulosActivos,
  precioDelNegocio,
} from '../src/modules/negocios/planDelNegocio.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

const RESTAURANTE = ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes'];
// Pro también trae las promociones y el informe en Excel (migraciones del 5 de diciembre de
// 2026), en el orden de los módulos.
const PRO = [...RESTAURANTE, 'auditoria', 'historial_caja', 'promociones', 'reportes_excel'];

/** Un plan del catálogo para las pruebas de las reglas. */
const PLAN_ESENCIAL = {
  clave: 'esencial',
  nombre: 'Esencial',
  precioMensual: aDecimal('70000'),
  precioAnual: aDecimal('700000'),
  maxUsuarios: 3,
  maxCajas: null,
  modulos: [],
};

/** Un negocio sin ajustes. */
const SIN_AJUSTES = {
  modulosAgregados: [],
  modulosQuitados: [],
  maxUsuarios: null,
  maxCajas: null,
  precioAcordado: null,
};

afterAll(async () => {
  await prisma.$disconnect();
});

describe('reglas del plan de un negocio', () => {
  it('los módulos activos son los del plan, más los agregados, menos los quitados, en orden', () => {
    expect(
      modulosActivos(RESTAURANTE, {
        modulosAgregados: ['auditoria'],
        modulosQuitados: ['domicilios', 'clientes'],
      }),
    ).toEqual(['avisos_mesero', 'inventario', 'reportes', 'auditoria']);
    // Una clave que ya no existe en el código se ignora.
    expect(
      modulosActivos(['inventario', 'modulo_retirado'], {
        modulosAgregados: [],
        modulosQuitados: [],
      }),
    ).toEqual(['inventario']);
  });

  it('los interruptores se guardan como diferencia con el plan', () => {
    expect(ajustesParaTener(RESTAURANTE, ['inventario', 'auditoria'])).toEqual({
      modulosAgregados: ['auditoria'],
      modulosQuitados: ['domicilios', 'avisos_mesero', 'clientes', 'reportes'],
    });
    expect(ajustesParaTener(RESTAURANTE, RESTAURANTE)).toEqual({
      modulosAgregados: [],
      modulosQuitados: [],
    });
  });

  it('al cambiar de plan no se agrega lo que el plan ya trae ni se quita lo que no trae', () => {
    // Esencial con domicilios pasa a Restaurante, que ya los trae.
    expect(
      limpiarAjustes(RESTAURANTE, { modulosAgregados: ['domicilios'], modulosQuitados: [] }),
    ).toEqual({ modulosAgregados: [], modulosQuitados: [] });
    // Pro sin auditoría pasa a Restaurante, que no la trae; Restaurante sin inventario pasa a
    // Pro y sigue sin inventario.
    expect(
      limpiarAjustes(RESTAURANTE, { modulosAgregados: [], modulosQuitados: ['auditoria'] }),
    ).toEqual({ modulosAgregados: [], modulosQuitados: [] });
    expect(limpiarAjustes(PRO, { modulosAgregados: [], modulosQuitados: ['inventario'] })).toEqual({
      modulosAgregados: [],
      modulosQuitados: ['inventario'],
    });
  });

  it('el límite de usuarios y el precio propios mandan sobre los del plan', () => {
    expect(limiteDeUsuarios(PLAN_ESENCIAL, { maxUsuarios: null })).toBe(3);
    expect(limiteDeUsuarios(PLAN_ESENCIAL, { maxUsuarios: 5 })).toBe(5);
    expect(limiteDeUsuarios({ maxUsuarios: null }, { maxUsuarios: null })).toBeNull();

    expect(precioDelNegocio(PLAN_ESENCIAL, { precioAcordado: null }, 'mensual').toString()).toBe(
      '70000',
    );
    expect(precioDelNegocio(PLAN_ESENCIAL, { precioAcordado: null }, 'anual').toString()).toBe(
      '700000',
    );
    // En la prueba, el del mes.
    expect(precioDelNegocio(PLAN_ESENCIAL, { precioAcordado: null }, null).toString()).toBe(
      '70000',
    );
    expect(
      precioDelNegocio(PLAN_ESENCIAL, { precioAcordado: aDecimal('85000') }, 'mensual').toString(),
    ).toBe('85000');
  });

  it('al cambiar de plan, el límite y el precio vuelven a los del plan; al cambiar de ciclo, el precio', () => {
    const anteriores = {
      modulosAgregados: ['domicilios'],
      modulosQuitados: [],
      maxUsuarios: 5,
      maxCajas: null,
      precioAcordado: aDecimal('85000'),
    };
    const base = { anteriores, plan: PLAN_ESENCIAL };

    // Sin cambios de plan ni de ciclo, todo se conserva.
    expect(ajustesQueQuedan({ ...base, cambiaDePlan: false, cambiaDeCiclo: false })).toEqual(
      anteriores,
    );
    // Cambia de ciclo: el precio era el de un mes.
    expect(ajustesQueQuedan({ ...base, cambiaDePlan: false, cambiaDeCiclo: true })).toMatchObject({
      maxUsuarios: 5,
      precioAcordado: null,
    });
    // Cambia de plan: límite y precio vuelven a los del plan.
    expect(ajustesQueQuedan({ ...base, cambiaDePlan: true, cambiaDeCiclo: false })).toMatchObject({
      modulosAgregados: ['domicilios'],
      maxUsuarios: null,
      precioAcordado: null,
    });
    // Lo que se manda manda, y un límite igual al del plan no es un ajuste.
    expect(
      ajustesQueQuedan({
        ...base,
        cambiaDePlan: true,
        cambiaDeCiclo: true,
        cambios: { modulos: [], maxUsuarios: 3, precioAcordado: '60000' },
      }),
    ).toEqual({ ...SIN_AJUSTES, precioAcordado: '60000' });
  });
});

describe('catálogo de planes', () => {
  /** @type {import('./ayudantes.js').NegocioDePrueba} */
  let negocio;

  beforeAll(async () => {
    negocio = await crearNegocioDePrueba('970000001', { plan: 'restaurante' });
    // Un plan archivado de una prueba anterior se vuelve a crear (la tabla planes no se vacía).
    await prisma.plan.deleteMany({ where: { clave: { startsWith: 'prueba_' } } });
    await prisma.plan.create({
      data: {
        clave: 'prueba_archivado',
        nombre: 'Plan viejo',
        precioMensual: '50000',
        precioAnual: '500000',
        archivado: true,
      },
    });
  });

  it('entrega los tres planes de la página de ventas, en orden, y los módulos', async () => {
    const res = await request(app).get('/planes').set('Authorization', negocio.encabezados.mesero);

    expect(res.status).toBe(200);
    // Las pruebas de la consola crean otros planes al mismo tiempo: quedan después, de último.
    expect(res.body.planes.slice(0, 3)).toEqual([
      {
        clave: 'esencial',
        nombre: 'Esencial',
        descripcion: 'Cafeterías y negocios pequeños',
        precioMensual: '70000',
        precioAnual: '700000',
        maxUsuarios: 3,
        // Los planes de restaurante no tienen varias cajas.
        maxCajas: null,
        modulos: [],
      },
      {
        clave: 'restaurante',
        nombre: 'Restaurante',
        descripcion: 'Restaurantes con meseros, cocina y domicilios',
        precioMensual: '120000',
        precioAnual: '1200000',
        maxUsuarios: 10,
        maxCajas: null,
        modulos: RESTAURANTE,
      },
      {
        clave: 'pro',
        nombre: 'Pro',
        descripcion: 'Negocios con mucho movimiento y varios turnos',
        precioMensual: '200000',
        precioAnual: '2000000',
        maxUsuarios: null,
        maxCajas: null,
        modulos: PRO,
      },
    ]);
    // Los de los restaurantes (las promociones son de SuperZenda).
    expect(res.body.modulos.map((/** @type {{ clave: string }} */ m) => m.clave)).toEqual(
      CLAVES_MODULOS.filter((clave) => MODULOS_OPCIONALES[clave].nichos.includes('restaurante')),
    );
    expect(res.body.modulos[0]).toEqual({
      clave: 'domicilios',
      nombre: 'Domicilios',
      descripcion: expect.any(String),
      nichos: ['restaurante'],
    });
  });

  it('pide sesión', async () => {
    expect((await request(app).get('/planes')).status).toBe(401);
  });
});

describe('plan personalizado de un negocio', () => {
  /** @type {import('./ayudantes.js').NegocioDePrueba} */
  let negocio;
  /** @type {import('./ayudantes.js').NegocioDePrueba} */
  let otroNegocio;

  /** @param {Record<string, unknown>} cambios */
  function ajustar(cambios) {
    return request(app)
      .patch('/negocios/actual/suscripcion')
      .set('Authorization', negocio.encabezados.administrador_zenda)
      .send(cambios);
  }

  beforeAll(async () => {
    negocio = await crearNegocioDePrueba('970000002', { plan: 'restaurante' });
    otroNegocio = await crearNegocioDePrueba('970000003', { plan: 'restaurante' });
  });

  it('los interruptores dejan al negocio con exactamente esos módulos, y lo ve toda la app', async () => {
    const res = await ajustar({ modulos: ['inventario', 'auditoria'] });

    expect(res.status).toBe(200);
    expect(res.body.modulos).toEqual(['inventario', 'auditoria']);
    expect(res.body.suscripcion.ajustes).toEqual({
      ...SIN_AJUSTES,
      modulosAgregados: ['auditoria'],
      modulosQuitados: ['domicilios', 'avisos_mesero', 'clientes', 'reportes'],
    });

    const delMesero = await request(app)
      .get('/auth/yo')
      .set('Authorization', negocio.encabezados.mesero);
    expect(delMesero.body.negocio.modulos).toEqual(['inventario', 'auditoria']);
  });

  it('los ajustes de un negocio no tocan a otro', async () => {
    const res = await request(app)
      .get('/negocios/actual')
      .set('Authorization', otroNegocio.encabezados.dueno);

    expect(res.body.modulos).toEqual(RESTAURANTE);
    expect(res.body.suscripcion.ajustes).toEqual(SIN_AJUSTES);
  });

  it('al pasar a Pro conserva lo que había quitado; lo agregado que Pro ya trae deja de ser ajuste', async () => {
    const res = await ajustar({ plan: 'pro' });

    expect(res.status).toBe(200);
    expect(res.body.suscripcion).toMatchObject({ plan: 'pro', nombrePlan: 'Pro', enPrueba: true });
    expect(res.body.suscripcion.ajustes).toEqual({
      ...SIN_AJUSTES,
      modulosQuitados: ['domicilios', 'avisos_mesero', 'clientes', 'reportes'],
    });
    expect(res.body.modulos).toEqual([
      'inventario',
      'auditoria',
      'historial_caja',
      'promociones',
      'reportes_excel',
    ]);
    expect(res.body.maxUsuarios).toBeNull();
  });

  it('Esencial con domicilios, 5 usuarios y precio acordado', async () => {
    const res = await ajustar({
      plan: 'esencial',
      cicloPago: 'mensual',
      modulos: ['domicilios'],
      maxUsuarios: 5,
      precioAcordado: '85000',
    });

    expect(res.status).toBe(200);
    expect(res.body.suscripcion).toMatchObject({
      plan: 'esencial',
      enPrueba: false,
      cicloPago: 'mensual',
      precio: '85000',
      ajustes: {
        modulosAgregados: ['domicilios'],
        modulosQuitados: [],
        maxUsuarios: 5,
        precioAcordado: '85000',
      },
    });
    expect(res.body.modulos).toEqual(['domicilios']);
    expect(res.body.maxUsuarios).toBe(5);

    // Queda en la auditoría con lo de antes.
    const auditoria = await conNegocio(negocio.tenantId, (tx) =>
      tx.auditoria.findFirst({
        where: { accion: 'cambiar_suscripcion' },
        orderBy: { fecha: 'desc' },
      }),
    );
    expect(auditoria?.detalle).toMatchObject({
      anterior: { plan: 'pro', maxUsuarios: null, precioAcordado: null },
      nuevo: {
        plan: 'esencial',
        modulosAgregados: ['domicilios'],
        maxUsuarios: 5,
        precioAcordado: '85000.00',
      },
    });
  });

  it('null devuelve el límite y el precio a los del plan; un límite igual al del plan no es ajuste', async () => {
    const res = await ajustar({ maxUsuarios: 3, precioAcordado: null });

    expect(res.body.suscripcion).toMatchObject({
      precio: '70000',
      ajustes: { maxUsuarios: null, precioAcordado: null },
    });
    expect(res.body.maxUsuarios).toBe(3);
    // Los módulos no se mandaron: siguen igual.
    expect(res.body.modulos).toEqual(['domicilios']);
  });

  it('al pagar otro plan, el límite y el precio vuelven a los del plan nuevo', async () => {
    await ajustar({ maxUsuarios: 5, precioAcordado: '85000' });

    const res = await request(app)
      .post('/negocios/actual/suscripcion/pagos')
      .set('Authorization', negocio.encabezados.administrador_zenda)
      .send({ plan: 'restaurante', cicloPago: 'mensual' });

    expect(res.status).toBe(200);
    expect(res.body.suscripcion).toMatchObject({
      plan: 'restaurante',
      precio: '120000',
      ajustes: SIN_AJUSTES,
    });
    expect(res.body.modulos).toEqual(RESTAURANTE);
    expect(res.body.maxUsuarios).toBe(10);
  });

  it('un plan archivado no se asigna, pero quien ya lo tiene lo conserva y lo renueva', async () => {
    const zenda = negocio.encabezados.administrador_zenda;

    const archivado = await ajustar({ plan: 'prueba_archivado' });
    expect(archivado.status).toBe(422);
    expect(archivado.body.error.code).toBe('PLAN_NO_EXISTE');
    expect((await ajustar({ plan: 'no_existe' })).body.error.code).toBe('PLAN_NO_EXISTE');

    // El negocio ya lo tenía (por ejemplo, de antes de archivarlo).
    await prisma.tenant.update({
      where: { id: negocio.tenantId },
      data: { plan: 'prueba_archivado' },
    });
    const renovado = await request(app)
      .post('/negocios/actual/suscripcion/pagos')
      .set('Authorization', zenda)
      .send({ plan: 'prueba_archivado', cicloPago: 'mensual' });
    expect(renovado.status).toBe(200);
    expect(renovado.body.suscripcion).toMatchObject({
      plan: 'prueba_archivado',
      nombrePlan: 'Plan viejo',
    });
  });

  it('valida los módulos, el límite y el precio', async () => {
    expect((await ajustar({ modulos: ['facturacion_magica'] })).status).toBe(400);
    expect((await ajustar({ maxUsuarios: 0 })).status).toBe(400);
    expect((await ajustar({ maxUsuarios: 2.5 })).status).toBe(400);
    expect((await ajustar({ precioAcordado: '85.000' })).status).toBe(400);
  });
});
