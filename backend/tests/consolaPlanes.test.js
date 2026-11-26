// @ts-check
// Pruebas de los planes en la consola de Zenda (/plataforma/planes):
// - La lista con los archivados al final y cuántos negocios tiene cada plan.
// - Crear un plan y editarlo: solo se guarda lo que cambia y queda en el historial.
// - Lo que se cambia en un plan les llega en vivo a los negocios que lo tienen, con sus ajustes.
// - Archivar: deja de ofrecerse; el plan por defecto no se puede archivar.
//
// Las pruebas solo editan planes que ellas mismas crean: los de la migración (Esencial,
// Restaurante, Pro) los usan las demás pruebas al mismo tiempo.
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { EVENTOS, emitirANegocio } from '../src/sockets/eventos.js';
import { crearCuentaZendaDePrueba, crearNegocioDePrueba } from './ayudantes.js';

// Los avisos en vivo se revisan sin abrir sockets: basta saber a quién se le emitió qué.
vi.mock('../src/sockets/eventos.js', async (importarOriginal) => ({
  .../** @type {object} */ (await importarOriginal()),
  emitirANegocio: vi.fn(),
}));

const app = createApp();
const avisos = vi.mocked(emitirANegocio);

/** @type {Awaited<ReturnType<typeof crearCuentaZendaDePrueba>>} */
let kevin;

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

/**
 * Un plan para las pruebas.
 * @param {string} clave
 * @param {Record<string, unknown>} [cambios]
 */
function planDePrueba(clave, cambios = {}) {
  return {
    clave,
    nombre: `Plan ${clave}`,
    precioMensual: '90000',
    precioAnual: '900000',
    maxUsuarios: 6,
    modulos: ['reportes', 'domicilios'],
    ...cambios,
  };
}

/** @param {string} entidadId */
function historialDe(entidadId) {
  return prisma.historialZenda.findMany({
    where: { cuentaId: kevin.cuentaId, entidadId },
    orderBy: { fecha: 'asc' },
  });
}

beforeAll(async () => {
  kevin = await crearCuentaZendaDePrueba('planes@zenda.test');
});

beforeEach(() => {
  avisos.mockClear();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('crear un plan', () => {
  it('lo crea de último, con los módulos en orden, y queda en el historial', async () => {
    const res = await consola('post', '/plataforma/planes', planDePrueba('consola_nuevo'));

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      clave: 'consola_nuevo',
      nombre: 'Plan consola_nuevo',
      descripcion: null,
      precioMensual: '90000',
      maxUsuarios: 6,
      modulos: ['domicilios', 'reportes'],
      archivado: false,
      negocios: 0,
    });
    const { _max } = await prisma.plan.aggregate({ _max: { orden: true } });
    expect(res.body.orden).toBe(_max.orden);

    const historial = await historialDe('consola_nuevo');
    expect(historial).toHaveLength(1);
    expect(historial[0]).toMatchObject({
      accion: 'crear_plan',
      entidad: 'planes',
      detalle: { plan: { clave: 'consola_nuevo', precioMensual: '90000' } },
    });
  });

  it('los negocios ya lo ven en el catálogo', async () => {
    const negocio = await crearNegocioDePrueba('613000009');

    const res = await request(app).get('/planes').set('Authorization', negocio.encabezados.mesero);

    expect(res.body.planes.map((/** @type {any} */ plan) => plan.clave)).toContain('consola_nuevo');
  });

  it('una clave que ya existe responde 409', async () => {
    const res = await consola('post', '/plataforma/planes', planDePrueba('restaurante'));

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PLAN_YA_EXISTE');
  });

  it('el límite de usuarios es obligatorio, y la clave, sin mayúsculas ni espacios', async () => {
    const sinLimite = planDePrueba('consola_sin_limite');
    delete sinLimite.maxUsuarios;

    const sinElLimite = await consola('post', '/plataforma/planes', sinLimite);
    const conMayusculas = await consola('post', '/plataforma/planes', planDePrueba('Plan Nuevo'));

    expect(sinElLimite.status).toBe(400);
    expect(conMayusculas.status).toBe(400);
  });
});

describe('editar un plan', () => {
  /** @type {import('./ayudantes.js').NegocioDePrueba} */
  let primero;
  /** @type {import('./ayudantes.js').NegocioDePrueba} */
  let segundo;
  /** @type {import('./ayudantes.js').NegocioDePrueba} */
  let deOtroPlan;

  beforeAll(async () => {
    await consola('post', '/plataforma/planes', planDePrueba('consola_mesa'));
    primero = await crearNegocioDePrueba('613000001', { plan: 'consola_mesa' });
    segundo = await crearNegocioDePrueba('613000002', { plan: 'consola_mesa' });
    deOtroPlan = await crearNegocioDePrueba('613000003', { plan: 'esencial' });
    // El primero tiene su plan personalizado: sin domicilios.
    await prisma.tenant.update({
      where: { id: primero.tenantId },
      data: { modulosQuitados: ['domicilios'] },
    });
  });

  it('agregarle un módulo les llega en vivo a sus negocios, cada uno con sus ajustes', async () => {
    const res = await consola('patch', '/plataforma/planes/consola_mesa', {
      modulos: ['auditoria', 'domicilios', 'reportes'],
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      modulos: ['domicilios', 'reportes', 'auditoria'],
      negocios: 2,
    });

    const porNegocio = new Map(
      avisos.mock.calls.map(([tenantId, evento, datos]) => [tenantId, { evento, datos }]),
    );
    expect([...porNegocio.keys()].sort()).toEqual([primero.tenantId, segundo.tenantId].sort());
    expect(porNegocio.get(segundo.tenantId)).toMatchObject({
      evento: EVENTOS.NEGOCIO_PLAN,
      datos: { modulos: ['domicilios', 'reportes', 'auditoria'], maxUsuarios: 6 },
    });
    // Lo acordado con el primero se conserva: sigue sin domicilios.
    expect(porNegocio.get(primero.tenantId)?.datos).toMatchObject({
      modulos: ['reportes', 'auditoria'],
      suscripcion: { ajustes: { modulosQuitados: ['domicilios'] } },
    });
    expect(porNegocio.has(deOtroPlan.tenantId)).toBe(false);
  });

  it('queda en el historial con lo de antes y lo nuevo, solo de lo que cambió', async () => {
    const historial = await historialDe('consola_mesa');

    expect(historial.at(-1)).toMatchObject({
      accion: 'editar_plan',
      detalle: {
        antes: { modulos: ['domicilios', 'reportes'] },
        despues: { modulos: ['domicilios', 'reportes', 'auditoria'] },
      },
    });
  });

  it('si nada cambia, no se guarda ni se avisa', async () => {
    const antes = await historialDe('consola_mesa');

    const res = await consola('patch', '/plataforma/planes/consola_mesa', {
      precioMensual: '90000.00',
      modulos: ['reportes', 'auditoria', 'domicilios'],
    });

    expect(res.status).toBe(200);
    expect(await historialDe('consola_mesa')).toHaveLength(antes.length);
    expect(avisos).not.toHaveBeenCalled();
  });

  it('el precio y el límite también les llegan; el orden y la descripción, no', async () => {
    const conPrecio = await consola('patch', '/plataforma/planes/consola_mesa', {
      precioMensual: 99000,
      maxUsuarios: 8,
    });
    // Como llega al negocio: el aviso viaja en JSON (los Decimal, como texto).
    const datos = JSON.parse(JSON.stringify(avisos.mock.calls[0]?.[2]));
    avisos.mockClear();
    const conOrden = await consola('patch', '/plataforma/planes/consola_mesa', {
      orden: 50,
      descripcion: 'Para probar',
    });

    expect(conPrecio.body).toMatchObject({ precioMensual: '99000', maxUsuarios: 8 });
    // Están en la prueba: pagan el precio del mes.
    expect(datos).toMatchObject({ maxUsuarios: 8, suscripcion: { precio: '99000' } });
    expect(conOrden.body).toMatchObject({ orden: 50, descripcion: 'Para probar' });
    expect(avisos).not.toHaveBeenCalled();
  });

  it('archivado deja de ofrecerse y va al final de la lista; sus negocios lo conservan', async () => {
    const res = await consola('patch', '/plataforma/planes/consola_mesa', { archivado: true });

    const catalogo = await request(app)
      .get('/planes')
      .set('Authorization', segundo.encabezados.mesero);
    const lista = await consola('get', '/plataforma/planes');
    const yo = await request(app).get('/auth/yo').set('Authorization', segundo.encabezados.mesero);

    expect(res.body.archivado).toBe(true);
    expect(catalogo.body.planes.map((/** @type {any} */ plan) => plan.clave)).not.toContain(
      'consola_mesa',
    );
    const archivados = lista.body.planes.filter((/** @type {any} */ plan) => plan.archivado);
    expect(lista.body.planes.slice(-archivados.length)).toEqual(archivados);
    expect(archivados.map((/** @type {any} */ plan) => plan.clave)).toContain('consola_mesa');
    expect(yo.status).toBe(200);
  });

  it('el plan con el que empiezan los negocios nuevos no se puede archivar', async () => {
    const res = await consola('patch', '/plataforma/planes/restaurante', { archivado: true });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('PLAN_POR_DEFECTO');
    expect(await prisma.plan.findUnique({ where: { clave: 'restaurante' } })).toMatchObject({
      archivado: false,
    });
  });

  it('un plan que no existe responde 404, y un cambio vacío, 400', async () => {
    const noExiste = await consola('patch', '/plataforma/planes/platino', { nombre: 'Platino' });
    const vacio = await consola('patch', '/plataforma/planes/consola_mesa', {});

    expect(noExiste.status).toBe(404);
    expect(noExiste.body.error.code).toBe('PLAN_NO_EXISTE');
    expect(vacio.status).toBe(400);
  });
});

describe('la lista de planes', () => {
  it('trae todos con cuántos negocios tiene cada uno, y los módulos que se les pueden poner', async () => {
    const res = await consola('get', '/plataforma/planes');

    expect(res.status).toBe(200);
    const porClave = new Map(res.body.planes.map((/** @type {any} */ plan) => [plan.clave, plan]));
    expect([...porClave.keys()]).toEqual(
      expect.arrayContaining(['esencial', 'restaurante', 'pro']),
    );
    expect(porClave.get('consola_mesa')).toMatchObject({ negocios: 2, archivado: true });
    expect(res.body.modulos).toHaveLength(9);
  });

  it('el token de un negocio no abre la consola', async () => {
    const negocio = await crearNegocioDePrueba('613000004');

    const res = await request(app)
      .get('/plataforma/planes')
      .set('Authorization', negocio.encabezados.administrador_zenda);

    expect(res.status).toBe(401);
  });
});
