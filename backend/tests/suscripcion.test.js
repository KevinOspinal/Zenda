// @ts-check
// Pruebas de la suscripción del negocio a Zenda: el estado según el último día pagado (en
// hora de Colombia), la fecha después de un pago, y lo que entrega el API.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { hashearContrasena } from '../src/lib/contrasenas.js';
import { prisma } from '../src/lib/db.js';
import { aDecimal } from '../src/lib/dinero.js';
import {
  diasEntre,
  fechaParaLaBase,
  hoyEnColombia,
  sumarDias,
  sumarMeses,
} from '../src/lib/fechas.js';
import { conNegocio } from '../src/lib/negocio.js';
import {
  estadoDeSuscripcion,
  presentarSuscripcion,
  vencimientoDespuesDelPago,
} from '../src/modules/negocios/suscripcion.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** Día de referencia de las pruebas de fechas. */
const HOY = '2026-11-20';

/** El plan Restaurante como lo trae la base. */
const RESTAURANTE = {
  clave: 'restaurante',
  nombre: 'Restaurante',
  precioMensual: aDecimal('120000'),
  precioAnual: aDecimal('1200000'),
  maxUsuarios: 10,
  maxCajas: null,
  modulos: ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes'],
};

/** Un negocio sin ajustes: tiene exactamente lo de su plan. */
const SIN_AJUSTES = {
  modulosAgregados: [],
  modulosQuitados: [],
  maxUsuarios: null,
  maxCajas: null,
  precioAcordado: null,
};

/**
 * Suscripción guardada al plan Restaurante que vence dentro de `dias` días desde HOY
 * (negativo: ya venció). En la prueba no tiene ciclo de pago.
 * @param {number} dias
 * @param {{ enPrueba?: boolean, suspendida?: boolean }} [opciones]
 */
function venceEn(dias, { enPrueba = false, suspendida = false } = {}) {
  return {
    plan: 'restaurante',
    cicloPago: enPrueba ? null : /** @type {const} */ ('mensual'),
    venceEl: fechaParaLaBase(sumarDias(HOY, dias)),
    suspendida,
    ...SIN_AJUSTES,
    planDeZenda: RESTAURANTE,
  };
}

/**
 * Un valor como lo recibe la app (el dinero llega como texto).
 * @param {unknown} valor
 */
const comoJson = (valor) => JSON.parse(JSON.stringify(valor));

afterAll(async () => {
  await prisma.$disconnect();
});

describe('fechas sin hora', () => {
  it('suma meses como en el calendario y se queda en el último día de un mes corto', () => {
    expect(sumarMeses('2026-11-19', 1)).toBe('2026-12-19');
    expect(sumarMeses('2026-12-19', 1)).toBe('2027-01-19');
    expect(sumarMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(sumarMeses('2028-01-31', 1)).toBe('2028-02-29');
    expect(sumarMeses('2026-11-19', 12)).toBe('2027-11-19');
  });

  it('cuenta los días entre dos fechas: 0 el mismo día y negativo si ya pasó', () => {
    expect(diasEntre('2026-11-20', '2026-11-20')).toBe(0);
    expect(diasEntre('2026-11-20', '2026-12-20')).toBe(30);
    expect(diasEntre('2026-11-20', '2026-11-17')).toBe(-3);
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02');
  });
});

describe('estado de la suscripción', () => {
  it('al día con más de 7 días y por vencer desde 7 días antes hasta el último día', () => {
    expect(estadoDeSuscripcion(venceEn(8), HOY)).toBe('al_dia');
    expect(estadoDeSuscripcion(venceEn(7), HOY)).toBe('por_vencer');
    expect(estadoDeSuscripcion(venceEn(0), HOY)).toBe('por_vencer');
  });

  it('vencida en los 3 días de gracia y suspendida desde el cuarto', () => {
    expect(estadoDeSuscripcion(venceEn(-1), HOY)).toBe('vencida');
    expect(estadoDeSuscripcion(venceEn(-3), HOY)).toBe('vencida');
    expect(estadoDeSuscripcion(venceEn(-4), HOY)).toBe('suspendida');
  });

  it('la prueba (sin ciclo de pago) se muestra como prueba hasta su último día, y vence igual que un plan', () => {
    expect(estadoDeSuscripcion(venceEn(25, { enPrueba: true }), HOY)).toBe('prueba');
    expect(estadoDeSuscripcion(venceEn(2, { enPrueba: true }), HOY)).toBe('prueba');
    expect(estadoDeSuscripcion(venceEn(-2, { enPrueba: true }), HOY)).toBe('vencida');
    expect(estadoDeSuscripcion(venceEn(-4, { enPrueba: true }), HOY)).toBe('suspendida');
  });

  it('suspendida a mano aunque la fecha no haya vencido', () => {
    expect(estadoDeSuscripcion(venceEn(20, { suspendida: true }), HOY)).toBe('suspendida');
  });

  it('entrega a la app el plan, lo que paga, las fechas, los días que quedan, el estado y los ajustes', () => {
    expect(comoJson(presentarSuscripcion(venceEn(-1), HOY))).toEqual({
      plan: 'restaurante',
      nombrePlan: 'Restaurante',
      enPrueba: false,
      cicloPago: 'mensual',
      precio: '120000',
      venceEl: '2026-11-19',
      graciaHasta: '2026-11-22',
      diasRestantes: -1,
      suspendidaAMano: false,
      estado: 'vencida',
      ajustes: SIN_AJUSTES,
    });
  });
});

describe('vencimiento después de un pago', () => {
  it('se suma al vencimiento si la cuenta funciona: no pierde días ni cambia su fecha de pago', () => {
    // Paga en la prueba, con 10 días por delante: el mes empieza cuando termina la prueba.
    expect(vencimientoDespuesDelPago(venceEn(10, { enPrueba: true }), 'mensual', HOY)).toBe(
      '2026-12-30',
    );
    // Paga 2 días tarde (en la gracia): sigue venciendo el mismo día del mes.
    expect(vencimientoDespuesDelPago(venceEn(-2), 'mensual', HOY)).toBe('2026-12-18');
    expect(vencimientoDespuesDelPago(venceEn(-2), 'anual', HOY)).toBe('2027-11-18');
  });

  it('si estaba suspendida por la fecha, se cuenta desde hoy', () => {
    expect(vencimientoDespuesDelPago(venceEn(-10), 'mensual', HOY)).toBe('2026-12-20');
  });
});

describe('la suscripción en el API', () => {
  /** @type {import('./ayudantes.js').NegocioDePrueba} */
  let negocio;

  beforeAll(async () => {
    negocio = await crearNegocioDePrueba('960000001', { plan: 'restaurante' });
  });

  it('un negocio nuevo prueba el plan Restaurante 1 mes desde hoy (hora de Colombia)', async () => {
    const res = await request(app)
      .get('/negocios/actual')
      .set('Authorization', negocio.encabezados.dueno);

    expect(res.status).toBe(200);
    const venceEl = sumarMeses(hoyEnColombia(), 1);
    expect(res.body.suscripcion).toEqual({
      plan: 'restaurante',
      nombrePlan: 'Restaurante',
      enPrueba: true,
      cicloPago: null,
      precio: '120000',
      venceEl,
      graciaHasta: sumarDias(venceEl, 3),
      diasRestantes: diasEntre(hoyEnColombia(), venceEl),
      suspendidaAMano: false,
      estado: 'prueba',
      ajustes: SIN_AJUSTES,
    });
    // Lo que puede usar: lo del plan Restaurante.
    expect(res.body.modulos).toEqual(RESTAURANTE.modulos);
    expect(res.body.maxUsuarios).toBe(10);
    // Los datos guardados no salen sueltos: solo dentro de `suscripcion`.
    for (const campo of ['plan', 'venceEl', 'suspendida', 'modulosAgregados', 'planDeZenda']) {
      expect(res.body).not.toHaveProperty(campo);
    }
  });

  it('el perfil de la sesión la trae para los avisos de la app', async () => {
    const res = await request(app).get('/auth/yo').set('Authorization', negocio.encabezados.mesero);

    expect(res.status).toBe(200);
    expect(res.body.negocio.suscripcion).toMatchObject({
      plan: 'restaurante',
      enPrueba: true,
      estado: 'prueba',
    });
    expect(res.body.negocio.modulos).toEqual(RESTAURANTE.modulos);
    expect(res.body.negocio.maxUsuarios).toBe(10);
  });

  it('el dueño no puede cambiarse el plan ni la fecha desde la configuración', async () => {
    const res = await request(app)
      .patch('/negocios/actual')
      .set('Authorization', negocio.encabezados.dueno)
      .send({
        propinaSugerida: '8',
        plan: 'pro',
        venceEl: '2030-01-01',
        suspendida: false,
        modulos: ['auditoria'],
        maxUsuarios: 50,
      });

    expect(res.status).toBe(200);
    expect(res.body.suscripcion).toMatchObject({
      plan: 'restaurante',
      enPrueba: true,
      venceEl: sumarMeses(hoyEnColombia(), 1),
      ajustes: SIN_AJUSTES,
    });
    expect(res.body.modulos).toEqual(RESTAURANTE.modulos);
  });
});

describe('cuenta suspendida', () => {
  const NIT = '960000002';
  const CONTRASENA = 'Suscripcion2026';
  /** @type {string} */
  let tenantId;

  /**
   * Deja el último día pagado del negocio a `dias` días de hoy (negativo: ya venció).
   * @param {number} dias
   * @param {{ suspendida?: boolean }} [opciones]
   */
  async function vencerEn(dias, { suspendida = false } = {}) {
    await prisma.tenant.update({
      where: { id: tenantId },
      data: { venceEl: fechaParaLaBase(sumarDias(hoyEnColombia(), dias)), suspendida },
    });
  }

  /** @param {string} email */
  function ingresar(email, password = CONTRASENA) {
    return request(app).post('/auth/login').send({ nit: NIT, email, password });
  }

  /** @param {string} refreshToken */
  function renovar(refreshToken) {
    return request(app).post('/auth/refresh').send({ refreshToken });
  }

  beforeAll(async () => {
    const negocio = await prisma.tenant.create({ data: { nombre: 'Café Moroso', nit: NIT } });
    tenantId = negocio.id;
    const passwordHash = await hashearContrasena(CONTRASENA);
    for (const rol of /** @type {const} */ (['administrador_zenda', 'dueno', 'mesero'])) {
      await conNegocio(tenantId, (tx) =>
        tx.usuario.create({
          data: { tenantId, nombre: rol, email: `${rol}@moroso.test`, passwordHash, rol },
        }),
      );
    }
  });

  it('en los 3 días de gracia todos siguen entrando', async () => {
    await vencerEn(-3);

    expect((await ingresar('dueno@moroso.test')).status).toBe(200);
    expect((await ingresar('mesero@moroso.test')).status).toBe(200);
  });

  it('desde el cuarto día nadie del negocio entra, con un mensaje claro', async () => {
    await vencerEn(-4);

    for (const email of ['dueno@moroso.test', 'mesero@moroso.test']) {
      const res = await ingresar(email);
      expect(res.status).toBe(403);
      expect(res.body.error).toEqual({
        code: 'CUENTA_SUSPENDIDA',
        message:
          'La cuenta de este negocio está suspendida; comuníquese con Zenda para reactivarla',
      });
    }
  });

  it('el administrador de Zenda sí entra, para registrar el pago', async () => {
    await vencerEn(-30);

    const res = await ingresar('administrador_zenda@moroso.test');
    expect(res.status).toBe(200);
  });

  it('con la contraseña equivocada no se revela que la cuenta está suspendida', async () => {
    await vencerEn(-30);

    const res = await ingresar('dueno@moroso.test', 'NoEsLaClave1');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('CREDENCIALES_INVALIDAS');
  });

  it('suspendida a mano, nadie entra aunque la fecha no haya vencido', async () => {
    await vencerEn(20, { suspendida: true });

    expect((await ingresar('dueno@moroso.test')).status).toBe(403);
    expect((await ingresar('administrador_zenda@moroso.test')).status).toBe(200);
  });

  it('quien ya estaba adentro no puede renovar la sesión; si el negocio paga, vuelve a servir', async () => {
    await vencerEn(5);
    const { refreshToken } = (await ingresar('mesero@moroso.test')).body;

    // Se suspende con el mesero adentro: la sesión no se renueva.
    await vencerEn(-4);
    const rechazada = await renovar(refreshToken);
    expect(rechazada.status).toBe(403);
    expect(rechazada.body.error.code).toBe('CUENTA_SUSPENDIDA');

    // El negocio paga: la misma sesión se renueva.
    await vencerEn(30);
    expect((await renovar(refreshToken)).status).toBe(200);
  });

  it('el administrador de Zenda renueva su sesión aunque la cuenta esté suspendida', async () => {
    await vencerEn(5);
    const { refreshToken } = (await ingresar('administrador_zenda@moroso.test')).body;

    await vencerEn(-10);
    expect((await renovar(refreshToken)).status).toBe(200);
  });
});

describe('el administrador de Zenda maneja la suscripción', () => {
  /** @type {import('./ayudantes.js').NegocioDePrueba} */
  let negocio;

  /**
   * @param {string} encabezado
   * @param {Record<string, unknown>} pago
   */
  function registrarPago(encabezado, pago) {
    return request(app)
      .post('/negocios/actual/suscripcion/pagos')
      .set('Authorization', encabezado)
      .send(pago);
  }

  /**
   * @param {string} encabezado
   * @param {Record<string, unknown>} cambios
   */
  function ajustar(encabezado, cambios) {
    return request(app)
      .patch('/negocios/actual/suscripcion')
      .set('Authorization', encabezado)
      .send(cambios);
  }

  /**
   * Último registro de auditoría de una acción en el negocio.
   * @param {string} accion
   */
  function ultimaAuditoria(accion) {
    return conNegocio(negocio.tenantId, (tx) =>
      tx.auditoria.findFirst({ where: { accion }, orderBy: { fecha: 'desc' } }),
    );
  }

  beforeAll(async () => {
    negocio = await crearNegocioDePrueba('960000003', { plan: 'restaurante' });
  });

  it('registra el pago en la prueba: el mes pagado empieza cuando termina la prueba', async () => {
    const finDeLaPrueba = sumarMeses(hoyEnColombia(), 1);

    const res = await registrarPago(negocio.encabezados.administrador_zenda, {
      plan: 'restaurante',
      cicloPago: 'mensual',
      nota: 'Nequi, $120.000',
    });

    expect(res.status).toBe(200);
    expect(res.body.suscripcion).toMatchObject({
      plan: 'restaurante',
      enPrueba: false,
      cicloPago: 'mensual',
      venceEl: sumarMeses(finDeLaPrueba, 1),
      estado: 'al_dia',
    });
    const auditoria = await ultimaAuditoria('registrar_pago_suscripcion');
    expect(auditoria?.usuarioId).toBe(negocio.usuarios.administrador_zenda);
    expect(auditoria?.detalle).toMatchObject({
      anterior: { plan: 'restaurante', cicloPago: null, venceEl: finDeLaPrueba },
      nuevo: { plan: 'restaurante', cicloPago: 'mensual', ...SIN_AJUSTES },
      nota: 'Nequi, $120.000',
    });
  });

  it('si estaba suspendida, el año se cuenta desde hoy y se quita la suspensión a mano', async () => {
    await prisma.tenant.update({
      where: { id: negocio.tenantId },
      data: { venceEl: fechaParaLaBase(sumarDias(hoyEnColombia(), -10)), suspendida: true },
    });

    const res = await registrarPago(negocio.encabezados.administrador_zenda, {
      plan: 'pro',
      cicloPago: 'anual',
    });

    expect(res.status).toBe(200);
    expect(res.body.suscripcion).toMatchObject({
      plan: 'pro',
      cicloPago: 'anual',
      venceEl: sumarMeses(hoyEnColombia(), 12),
      suspendidaAMano: false,
      estado: 'al_dia',
    });
  });

  it('corrige la fecha y suspende la cuenta a mano, y queda en la auditoría', async () => {
    const conFecha = await ajustar(negocio.encabezados.administrador_zenda, {
      venceEl: '2027-03-01',
    });
    expect(conFecha.status).toBe(200);
    expect(conFecha.body.suscripcion.venceEl).toBe('2027-03-01');

    const suspendida = await ajustar(negocio.encabezados.administrador_zenda, {
      suspendida: true,
    });
    expect(suspendida.body.suscripcion).toMatchObject({
      venceEl: '2027-03-01',
      suspendidaAMano: true,
      estado: 'suspendida',
    });
    const auditoria = await ultimaAuditoria('cambiar_suscripcion');
    expect(auditoria?.detalle).toMatchObject({
      anterior: { suspendida: false },
      nuevo: { suspendida: true, venceEl: '2027-03-01' },
    });

    const reactivada = await ajustar(negocio.encabezados.administrador_zenda, {
      suspendida: false,
    });
    expect(reactivada.body.suscripcion.estado).toBe('al_dia');
  });

  it('volver a la prueba borra el ciclo; en ella se cambia el plan que prueba; salir necesita ciclo', async () => {
    const zenda = negocio.encabezados.administrador_zenda;

    const enPrueba = await ajustar(zenda, { enPrueba: true });
    expect(enPrueba.body.suscripcion).toMatchObject({
      plan: 'pro',
      enPrueba: true,
      cicloPago: null,
      estado: 'prueba',
    });

    // Cambiar de plan en la prueba: prueba otro plan, sin salir de ella.
    const otroPlan = await ajustar(zenda, { plan: 'esencial' });
    expect(otroPlan.body.suscripcion).toMatchObject({ plan: 'esencial', enPrueba: true });

    const sinCiclo = await ajustar(zenda, { enPrueba: false });
    expect(sinCiclo.status).toBe(422);
    expect(sinCiclo.body.error.code).toBe('FALTA_CICLO_DE_PAGO');

    // Dar un ciclo la saca de la prueba.
    const conCiclo = await ajustar(zenda, { plan: 'pro', cicloPago: 'anual' });
    expect(conCiclo.body.suscripcion).toMatchObject({
      plan: 'pro',
      enPrueba: false,
      cicloPago: 'anual',
    });
  });

  it('nadie más puede registrar pagos ni corregir la suscripción, ni siquiera el dueño', async () => {
    for (const rol of /** @type {const} */ (['dueno', 'administrador', 'cajero'])) {
      const pago = await registrarPago(negocio.encabezados[rol], {
        plan: 'pro',
        cicloPago: 'anual',
      });
      expect(pago.status, rol).toBe(403);
      const ajuste = await ajustar(negocio.encabezados[rol], { venceEl: '2030-01-01' });
      expect(ajuste.status, rol).toBe(403);
    }
  });

  it('valida el plan, el ciclo y la fecha', async () => {
    const zenda = negocio.encabezados.administrador_zenda;

    // La prueba no es un plan: no se paga.
    const prueba = await registrarPago(zenda, { plan: 'prueba', cicloPago: 'mensual' });
    expect(prueba.status).toBe(422);
    expect(prueba.body.error.code).toBe('PLAN_NO_EXISTE');
    expect((await registrarPago(zenda, { plan: 'Plan Pro', cicloPago: 'anual' })).status).toBe(400);
    expect((await registrarPago(zenda, { plan: 'pro', cicloPago: 'semanal' })).status).toBe(400);
    expect((await ajustar(zenda, { venceEl: '19/12/2026' })).status).toBe(400);
    expect((await ajustar(zenda, { enPrueba: true, cicloPago: 'mensual' })).status).toBe(400);
    expect((await ajustar(zenda, {})).status).toBe(400);
  });
});
