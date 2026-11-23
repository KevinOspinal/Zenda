// @ts-check
// Pruebas del ingreso a la consola de Zenda (/plataforma/auth):
// - Ingresar, el bloqueo por intentos fallidos y que la sesión dure un tiempo fijo.
// - Que la sesión de la consola y la de un negocio no se crucen en ningún sentido.
// - Rotación del refresh token, cierre de sesión y cuentas desactivadas.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { consolaHabilitada } from '../src/middlewares/consola.js';
import { MAXIMO_INTENTOS_FALLIDOS } from '../src/modules/auth/auth.service.js';
import { crearCuentaZendaDePrueba, crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();
const CONTRASENA = 'Consola-de-prueba-2026';

/** @type {Awaited<ReturnType<typeof crearNegocioDePrueba>>} */
let negocio;
/** @type {Awaited<ReturnType<typeof crearCuentaZendaDePrueba>>} */
let kevin;

/**
 * Ingresa a la consola por el API.
 * @param {string} email
 * @param {string} [password]
 */
function ingresar(email, password = CONTRASENA) {
  return request(app).post('/plataforma/auth/login').send({ email, password });
}

/** @param {string} refreshToken */
function renovar(refreshToken) {
  return request(app).post('/plataforma/auth/refresh').send({ refreshToken });
}

beforeAll(async () => {
  negocio = await crearNegocioDePrueba('611000001');
  kevin = await crearCuentaZendaDePrueba('kevin@zenda.test', { contrasena: CONTRASENA });
  await crearCuentaZendaDePrueba('bloqueo@zenda.test', { contrasena: CONTRASENA });
  await crearCuentaZendaDePrueba('inactiva@zenda.test', { contrasena: CONTRASENA, activa: false });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('ingresar a la consola', () => {
  it('con el correo y la contraseña entrega la sesión, que dura 12 horas', async () => {
    const antes = Date.now();
    // El correo no distingue mayúsculas.
    const res = await ingresar('Kevin@Zenda.test');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      tokenAcceso: expect.any(String),
      refreshToken: expect.stringMatching(/^consola\./),
      expiraEnSegundos: 900,
      cuenta: { id: kevin.cuentaId, nombre: 'Zenda kevin@zenda.test', email: 'kevin@zenda.test' },
    });
    const horas = (new Date(res.body.sesionHasta).getTime() - antes) / 3_600_000;
    expect(horas).toBeGreaterThan(11.99);
    expect(horas).toBeLessThan(12.01);

    const cuenta = await prisma.cuentaZenda.findUniqueOrThrow({ where: { id: kevin.cuentaId } });
    expect(cuenta.ultimoIngreso).not.toBeNull();
  });

  it('el mismo mensaje si falla el correo, la contraseña o la cuenta está desactivada', async () => {
    const respuestas = await Promise.all([
      ingresar('kevin@zenda.test', 'otra-contrasena'),
      ingresar('nadie@zenda.test'),
      ingresar('inactiva@zenda.test'),
    ]);

    for (const res of respuestas) {
      expect(res.status).toBe(401);
      expect(res.body.error).toEqual({
        code: 'CREDENCIALES_INVALIDAS',
        message: 'Correo o contraseña incorrectos',
      });
    }
  });

  it('tras varios intentos fallidos la cuenta se bloquea, aun con la contraseña correcta', async () => {
    for (let intento = 0; intento < MAXIMO_INTENTOS_FALLIDOS; intento++) {
      await ingresar('bloqueo@zenda.test', 'equivocada');
    }

    const res = await ingresar('bloqueo@zenda.test');

    expect(res.status).toBe(423);
    expect(res.body.error.code).toBe('CUENTA_BLOQUEADA');
  });

  it('un usuario de un negocio no entra a la consola', async () => {
    const res = await ingresar('administrador_zenda@611000001.test');

    expect(res.status).toBe(401);
  });
});

describe('la sesión de la consola y la de un negocio no se cruzan', () => {
  it('el token de la consola abre la consola, pero no las rutas de un negocio', async () => {
    const consola = await request(app)
      .get('/plataforma/auth/yo')
      .set('Authorization', kevin.encabezado);
    const negocioActual = await request(app)
      .get('/negocios/actual')
      .set('Authorization', kevin.encabezado);

    expect(consola.status).toBe(200);
    expect(consola.body.cuenta).toMatchObject({ id: kevin.cuentaId, email: 'kevin@zenda.test' });
    expect(negocioActual.status).toBe(401);
    expect(negocioActual.body.error.code).toBe('TOKEN_INVALIDO');
  });

  it('el token de un negocio, aunque sea del administrador de Zenda, no abre la consola', async () => {
    const res = await request(app)
      .get('/plataforma/auth/yo')
      .set('Authorization', negocio.encabezados.administrador_zenda);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_INVALIDO');
  });

  it('los refresh tokens tampoco se cruzan', async () => {
    const { body: sesion } = await ingresar('kevin@zenda.test');

    const enUnNegocio = await request(app)
      .post('/auth/refresh')
      .send({ refreshToken: sesion.refreshToken });
    const deUnNegocio = await renovar(`${negocio.tenantId}.secreto-cualquiera`);

    expect(enUnNegocio.status).toBe(401);
    expect(deUnNegocio.status).toBe(401);
    expect(deUnNegocio.body.error.code).toBe('REFRESH_INVALIDO');
  });
});

describe('renovar y cerrar la sesión', () => {
  it('cada refresh token sirve una vez y renovar no alarga la sesión', async () => {
    const { body: sesion } = await ingresar('kevin@zenda.test');

    const res = await renovar(sesion.refreshToken);

    expect(res.status).toBe(200);
    expect(res.body.refreshToken).not.toBe(sesion.refreshToken);
    expect(res.body.sesionHasta).toBe(sesion.sesionHasta);
  });

  it('si un refresh token ya usado vuelve a llegar, se cierran todas las sesiones de la cuenta', async () => {
    const { body: sesion } = await ingresar('kevin@zenda.test');
    const { body: renovada } = await renovar(sesion.refreshToken);

    const robado = await renovar(sesion.refreshToken);
    const legitimo = await renovar(renovada.refreshToken);

    expect(robado.status).toBe(401);
    expect(legitimo.status).toBe(401);
  });

  it('cuando termina la sesión ya no se renueva', async () => {
    const { body: sesion } = await ingresar('kevin@zenda.test');
    await prisma.sesionZenda.updateMany({
      where: { cuentaId: kevin.cuentaId, revocadaEn: null },
      data: { expiraEn: new Date(Date.now() - 1000) },
    });

    const res = await renovar(sesion.refreshToken);

    expect(res.status).toBe(401);
  });

  it('al cerrar sesión el refresh token deja de servir; cerrarla dos veces no es un error', async () => {
    const { body: sesion } = await ingresar('kevin@zenda.test');

    const primera = await request(app)
      .post('/plataforma/auth/logout')
      .send({ refreshToken: sesion.refreshToken });
    const segunda = await request(app)
      .post('/plataforma/auth/logout')
      .send({ refreshToken: sesion.refreshToken });

    expect(primera.status).toBe(204);
    expect(segunda.status).toBe(204);
    expect((await renovar(sesion.refreshToken)).status).toBe(401);
  });

  it('una cuenta desactivada sale en la siguiente petición, sin esperar a que venza el token', async () => {
    const pedro = await crearCuentaZendaDePrueba('pedro@zenda.test');
    await prisma.cuentaZenda.update({ where: { id: pedro.cuentaId }, data: { activa: false } });

    const res = await request(app)
      .get('/plataforma/auth/yo')
      .set('Authorization', pedro.encabezado);

    expect(res.status).toBe(401);
  });
});

describe('consola encendida o apagada', () => {
  it('por defecto está encendida en desarrollo y apagada en producción', () => {
    expect(consolaHabilitada({ NODE_ENV: 'development' })).toBe(true);
    expect(consolaHabilitada({ NODE_ENV: 'test' })).toBe(true);
    expect(consolaHabilitada({ NODE_ENV: 'production' })).toBe(false);
    expect(consolaHabilitada({ NODE_ENV: 'production', CONSOLA_HABILITADA: true })).toBe(true);
    expect(consolaHabilitada({ NODE_ENV: 'development', CONSOLA_HABILITADA: false })).toBe(false);
  });
});
