// @ts-check
// Pruebas de los textos de la suscripción a Zenda: fechas del plan, el aviso de cada estado y
// el enlace de WhatsApp.
import { describe, expect, it } from 'vitest';
import {
  avisoDeSuscripcion,
  enlaceWhatsAppZenda,
  esSuscripcionGuardada,
  formatearFechaDelPlan,
  resumenDeSuscripcion,
} from '../../app/utils/suscripcion.js';

const HOY = '2026-11-20';

/**
 * Suscripción como la entrega el API.
 * @param {Partial<import('../../app/utils/suscripcion.js').Suscripcion>} cambios
 * @returns {import('../../app/utils/suscripcion.js').Suscripcion}
 */
const suscripcion = (cambios) => ({
  plan: 'restaurante',
  cicloPago: 'mensual',
  venceEl: '2026-12-19',
  graciaHasta: '2026-12-22',
  diasRestantes: 29,
  suspendidaAMano: false,
  estado: 'al_dia',
  ...cambios,
});

describe('fechas del plan', () => {
  it('dice el día y el mes, y el año solo si no es el de hoy', () => {
    expect(formatearFechaDelPlan('2026-12-19', HOY)).toBe('19 de diciembre');
    expect(formatearFechaDelPlan('2027-01-05', HOY)).toBe('5 de enero de 2027');
  });

  it('no se corre de día por la zona horaria del dispositivo', () => {
    // new Date('2026-12-01') en Colombia sería el 30 de noviembre a las 7 p. m.
    expect(formatearFechaDelPlan('2026-12-01', HOY)).toBe('1 de diciembre');
  });
});

describe('aviso del plan', () => {
  it('al día no muestra nada', () => {
    expect(avisoDeSuscripcion(suscripcion({}), HOY)).toBeNull();
  });

  it('en la prueba dice cuántos días quedan y se puede ocultar por hoy', () => {
    const aviso = avisoDeSuscripcion(
      suscripcion({ plan: 'prueba', cicloPago: null, diasRestantes: 12, estado: 'prueba' }),
      HOY,
    );
    expect(aviso).toMatchObject({
      color: 'info',
      titulo: 'Prueba gratis: te quedan 12 días',
      descripcion:
        'Va hasta el 19 de diciembre. Escríbenos para elegir tu plan y seguir sin interrupciones.',
      cerrable: true,
    });
    expect(
      avisoDeSuscripcion(suscripcion({ plan: 'prueba', diasRestantes: 1, estado: 'prueba' }), HOY)
        ?.titulo,
    ).toBe('Prueba gratis: te queda 1 día');
    expect(
      avisoDeSuscripcion(suscripcion({ plan: 'prueba', diasRestantes: 0, estado: 'prueba' }), HOY)
        ?.titulo,
    ).toBe('Hoy es el último día de tu prueba gratis');
  });

  it('por vencer dice cuándo, en amarillo', () => {
    const porVencer = (diasRestantes) =>
      avisoDeSuscripcion(suscripcion({ diasRestantes, estado: 'por_vencer' }), HOY);
    expect(porVencer(5)).toMatchObject({
      color: 'warning',
      titulo: 'Tu plan Restaurante vence en 5 días',
      cerrable: true,
    });
    expect(porVencer(1)?.titulo).toBe('Tu plan Restaurante vence mañana');
    expect(porVencer(0)?.titulo).toBe('Tu plan Restaurante vence hoy');
  });

  it('vencida dice hasta cuándo puede pagar, en rojo y sin poder ocultarse', () => {
    const vencida = suscripcion({
      venceEl: '2026-11-19',
      graciaHasta: '2026-11-22',
      diasRestantes: -1,
      estado: 'vencida',
    });
    expect(avisoDeSuscripcion(vencida, HOY)).toEqual({
      color: 'error',
      icono: 'i-lucide-circle-alert',
      titulo: 'Tu plan venció el 19 de noviembre',
      descripcion:
        'Tienes hasta el 22 de noviembre para pagar. Después, nadie del negocio podrá ingresar a Zenda.',
      cerrable: false,
    });
    expect(avisoDeSuscripcion({ ...vencida, plan: 'prueba' }, HOY)?.titulo).toBe(
      'Tu prueba gratis terminó el 19 de noviembre',
    );
  });
});

describe('enlace de WhatsApp de Zenda', () => {
  it('lleva el negocio y el motivo en el mensaje', () => {
    const enlace = enlaceWhatsAppZenda({ nombre: 'La Industria', nit: '900111222' }, 'renovar');
    expect(enlace.startsWith('https://wa.me/573137977250?text=')).toBe(true);
    expect(decodeURIComponent(enlace.split('text=')[1])).toBe(
      'Hola, soy de La Industria (NIT 900111222) y quiero renovar mi plan de Zenda.',
    );
  });

  it('sin el nombre del negocio, usa el NIT', () => {
    const enlace = enlaceWhatsAppZenda({ nit: '900111222' }, 'reactivar');
    expect(decodeURIComponent(enlace.split('text=')[1])).toBe(
      'Hola, soy del negocio con NIT 900111222 y quiero reactivar la cuenta en Zenda.',
    );
  });
});

describe('el plan en la auditoría', () => {
  it('resume la suscripción de antes y la de ahora en una línea', () => {
    const anterior = { plan: 'prueba', cicloPago: null, venceEl: '2026-12-19', suspendida: false };
    const nuevo = {
      plan: 'restaurante',
      cicloPago: 'mensual',
      venceEl: '2027-01-19',
      suspendida: true,
    };

    expect(esSuscripcionGuardada(anterior)).toBe(true);
    expect(esSuscripcionGuardada('Nequi')).toBe(false);
    expect(esSuscripcionGuardada({ llave: 'x' })).toBe(false);
    expect(resumenDeSuscripcion(anterior, HOY)).toBe('Prueba gratis, hasta el 19 de diciembre');
    expect(resumenDeSuscripcion(nuevo, HOY)).toBe(
      'Restaurante mensual, hasta el 19 de enero de 2027, suspendida',
    );
  });
});
