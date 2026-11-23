// @ts-check
// Pruebas del historial de la consola de Zenda (GET /plataforma/historial): qué hizo cada cuenta
// de Zenda, de lo más reciente a lo más antiguo, con el nombre de lo que se cambió, y sus
// filtros.
//
// El historial lo comparten todas las pruebas: cada consulta filtra por una cuenta o por algo
// que solo crea este archivo.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { hoyEnColombia } from '../src/lib/fechas.js';
import { crearCuentaZendaDePrueba, crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** @type {Awaited<ReturnType<typeof crearCuentaZendaDePrueba>>} */
let ana;
/** @type {Awaited<ReturnType<typeof crearCuentaZendaDePrueba>>} */
let bruno;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let negocio;

/**
 * Consulta el historial con la sesión de Ana.
 * @param {Record<string, string>} [filtros]
 */
function historial(filtros = {}) {
  return request(app)
    .get('/plataforma/historial')
    .query(filtros)
    .set('Authorization', ana.encabezado);
}

/** @param {{ body: { registros: { accion: string }[] } }} res */
const acciones = (res) => res.body.registros.map((registro) => registro.accion);

beforeAll(async () => {
  ana = await crearCuentaZendaDePrueba('historial-ana@zenda.test');
  bruno = await crearCuentaZendaDePrueba('historial-bruno@zenda.test');
  negocio = await crearNegocioDePrueba('614000001', { plan: 'restaurante' });

  // Ana crea un plan y registra un pago; después Bruno edita el plan.
  await request(app).post('/plataforma/planes').set('Authorization', ana.encabezado).send({
    clave: 'consola_historial',
    nombre: 'Historial',
    precioMensual: 50000,
    precioAnual: 500000,
    maxUsuarios: 2,
  });
  await request(app)
    .post(`/plataforma/negocios/${negocio.tenantId}/pagos`)
    .set('Authorization', ana.encabezado)
    .send({ plan: 'restaurante', cicloPago: 'mensual' });
  await request(app)
    .patch('/plataforma/planes/consola_historial')
    .set('Authorization', bruno.encabezado)
    .send({ maxUsuarios: 4 });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('el historial de la consola', () => {
  it('la historia de un plan: lo más reciente primero, con quién lo hizo y el nombre del plan', async () => {
    const res = await historial({ entidad: 'planes', entidadId: 'consola_historial' });

    expect(res.status).toBe(200);
    expect(res.body.registros).toMatchObject([
      {
        accion: 'editar_plan',
        cuenta: { id: bruno.cuentaId, nombre: 'Zenda historial-bruno@zenda.test' },
        entidadNombre: 'Historial',
        detalle: { antes: { maxUsuarios: 2 }, despues: { maxUsuarios: 4 } },
      },
      {
        accion: 'crear_plan',
        cuenta: { id: ana.cuentaId },
        entidadNombre: 'Historial',
      },
    ]);
  });

  it('lo hecho en un negocio trae el nombre del negocio', async () => {
    const res = await historial({ entidad: 'tenants', entidadId: negocio.tenantId });

    expect(res.body.registros).toMatchObject([
      {
        accion: 'registrar_pago_suscripcion',
        entidad: 'tenants',
        cuenta: { id: ana.cuentaId },
        entidadNombre: 'Negocio 614000001',
      },
    ]);
  });

  it('filtra por cuenta y por acción', async () => {
    const deAna = await historial({ cuentaId: ana.cuentaId });
    const soloPlanes = await historial({ cuentaId: ana.cuentaId, accion: 'crear_plan' });

    expect(acciones(deAna)).toEqual(['registrar_pago_suscripcion', 'crear_plan']);
    expect(acciones(soloPlanes)).toEqual(['crear_plan']);
  });

  it('filtra por fechas, en hora de Colombia', async () => {
    const hoy = hoyEnColombia();

    const deHoy = await historial({ cuentaId: ana.cuentaId, desde: hoy, hasta: hoy });
    const deAyer = await historial({ cuentaId: ana.cuentaId, hasta: '2026-01-01' });

    expect(deHoy.body.registros).toHaveLength(2);
    expect(deAyer.body.registros).toEqual([]);
  });

  it('un filtro inválido responde 400', async () => {
    const accion = await historial({ accion: 'borrar_todo' });
    const cuenta = await historial({ cuentaId: 'ana' });
    const fecha = await historial({ desde: '24/11/2026' });

    expect([accion.status, cuenta.status, fecha.status]).toEqual([400, 400, 400]);
  });

  it('el token de un negocio no abre la consola', async () => {
    const res = await request(app)
      .get('/plataforma/historial')
      .set('Authorization', negocio.encabezados.administrador_zenda);

    expect(res.status).toBe(401);
  });
});
