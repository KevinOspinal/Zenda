// @ts-check
// Pruebas de la suscripción del negocio a Zenda: el estado según el último día pagado (en
// hora de Colombia), la fecha después de un pago, y lo que entrega el API.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import {
  diasEntre,
  fechaParaLaBase,
  hoyEnColombia,
  sumarDias,
  sumarMeses,
} from '../src/lib/fechas.js';
import {
  estadoDeSuscripcion,
  presentarSuscripcion,
  vencimientoDespuesDelPago,
} from '../src/modules/negocios/suscripcion.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** Día de referencia de las pruebas de fechas. */
const HOY = '2026-11-20';

/**
 * Suscripción guardada que vence dentro de `dias` días desde HOY (negativo: ya venció).
 * @param {number} dias
 * @param {{ plan?: import('../src/modules/negocios/suscripcion.js').Plan, suspendida?: boolean }} [opciones]
 */
function venceEn(dias, { plan = 'restaurante', suspendida = false } = {}) {
  return {
    plan,
    cicloPago: plan === 'prueba' ? null : /** @type {const} */ ('mensual'),
    venceEl: fechaParaLaBase(sumarDias(HOY, dias)),
    suspendida,
  };
}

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

  it('la prueba se muestra como prueba hasta su último día, y vence igual que un plan', () => {
    expect(estadoDeSuscripcion(venceEn(25, { plan: 'prueba' }), HOY)).toBe('prueba');
    expect(estadoDeSuscripcion(venceEn(2, { plan: 'prueba' }), HOY)).toBe('prueba');
    expect(estadoDeSuscripcion(venceEn(-2, { plan: 'prueba' }), HOY)).toBe('vencida');
    expect(estadoDeSuscripcion(venceEn(-4, { plan: 'prueba' }), HOY)).toBe('suspendida');
  });

  it('suspendida a mano aunque la fecha no haya vencido', () => {
    expect(estadoDeSuscripcion(venceEn(20, { suspendida: true }), HOY)).toBe('suspendida');
  });

  it('entrega a la app el plan, las fechas, los días que quedan y el estado', () => {
    expect(presentarSuscripcion(venceEn(-1), HOY)).toEqual({
      plan: 'restaurante',
      cicloPago: 'mensual',
      venceEl: '2026-11-19',
      graciaHasta: '2026-11-22',
      diasRestantes: -1,
      suspendidaAMano: false,
      estado: 'vencida',
    });
  });
});

describe('vencimiento después de un pago', () => {
  it('se suma al vencimiento si la cuenta funciona: no pierde días ni cambia su fecha de pago', () => {
    // Paga en la prueba, con 10 días por delante: el mes empieza cuando termina la prueba.
    expect(vencimientoDespuesDelPago(venceEn(10, { plan: 'prueba' }), 'mensual', HOY)).toBe(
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
    negocio = await crearNegocioDePrueba('960000001');
  });

  it('un negocio nuevo empieza con 1 mes de prueba desde hoy (hora de Colombia)', async () => {
    const res = await request(app)
      .get('/negocios/actual')
      .set('Authorization', negocio.encabezados.dueno);

    expect(res.status).toBe(200);
    const venceEl = sumarMeses(hoyEnColombia(), 1);
    expect(res.body.suscripcion).toEqual({
      plan: 'prueba',
      cicloPago: null,
      venceEl,
      graciaHasta: sumarDias(venceEl, 3),
      diasRestantes: diasEntre(hoyEnColombia(), venceEl),
      suspendidaAMano: false,
      estado: 'prueba',
    });
    // Los datos guardados no salen sueltos: solo dentro de `suscripcion`.
    expect(res.body).not.toHaveProperty('venceEl');
    expect(res.body).not.toHaveProperty('suspendida');
  });

  it('el perfil de la sesión la trae para los avisos de la app', async () => {
    const res = await request(app).get('/auth/yo').set('Authorization', negocio.encabezados.mesero);

    expect(res.status).toBe(200);
    expect(res.body.negocio.suscripcion).toMatchObject({ plan: 'prueba', estado: 'prueba' });
  });

  it('el dueño no puede cambiarse el plan ni la fecha desde la configuración', async () => {
    const res = await request(app)
      .patch('/negocios/actual')
      .set('Authorization', negocio.encabezados.dueno)
      .send({ propinaSugerida: '8', plan: 'pro', venceEl: '2030-01-01', suspendida: false });

    expect(res.status).toBe(200);
    expect(res.body.suscripcion).toMatchObject({
      plan: 'prueba',
      venceEl: sumarMeses(hoyEnColombia(), 1),
    });
  });
});
