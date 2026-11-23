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
  vigenciaDelPlan,
} from '../../app/utils/suscripcion.js';

const HOY = '2026-11-20';

/**
 * Suscripción como la entrega el API.
 * @param {Partial<import('../../app/utils/suscripcion.js').Suscripcion>} cambios
 * @returns {import('../../app/utils/suscripcion.js').Suscripcion}
 */
const suscripcion = (cambios) => ({
  plan: 'restaurante',
  nombrePlan: 'Restaurante',
  enPrueba: false,
  cicloPago: 'mensual',
  precio: '120000',
  venceEl: '2026-12-19',
  graciaHasta: '2026-12-22',
  diasRestantes: 29,
  suspendidaAMano: false,
  estado: 'al_dia',
  ajustes: { modulosAgregados: [], modulosQuitados: [], maxUsuarios: null, precioAcordado: null },
  ...cambios,
});

/** En la prueba no hay ciclo de pago. */
const EN_PRUEBA = /** @type {const} */ ({ enPrueba: true, cicloPago: null, estado: 'prueba' });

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

  it('en la prueba usa la marca, dice cuántos días quedan y se puede ocultar por hoy', () => {
    /** @param {number} diasRestantes */
    const enPrueba = (diasRestantes) =>
      avisoDeSuscripcion(suscripcion({ ...EN_PRUEBA, diasRestantes }), HOY);
    expect(enPrueba(12)).toEqual({
      color: 'primary',
      icono: 'i-lucide-sparkles',
      etiqueta: 'Prueba gratis',
      titulo: 'Te quedan 12 días de prueba',
      descripcion:
        'Va hasta el 19 de diciembre. Escríbenos para elegir tu plan y seguir sin interrupciones.',
      contador: { valor: '12', unidad: 'días' },
      restante: 0.4,
      cerrable: true,
    });
    expect(enPrueba(1)).toMatchObject({
      titulo: 'Te queda 1 día de prueba',
      contador: { valor: '1', unidad: 'día' },
    });
    expect(enPrueba(0)).toMatchObject({
      titulo: 'Hoy es el último día de tu prueba',
      contador: { valor: 'Hoy', unidad: 'último día' },
      restante: 0,
    });
  });

  it('la barra de la prueba no se pasa de llena si Zenda alarga la prueba', () => {
    const larga = avisoDeSuscripcion(suscripcion({ ...EN_PRUEBA, diasRestantes: 45 }), HOY);
    expect(larga?.restante).toBe(1);
  });

  it('por vencer dice cuándo, en amarillo, con el nombre del plan arriba', () => {
    /** @param {number} diasRestantes */
    const porVencer = (diasRestantes) =>
      avisoDeSuscripcion(suscripcion({ diasRestantes, estado: 'por_vencer' }), HOY);
    expect(porVencer(5)).toMatchObject({
      color: 'warning',
      etiqueta: 'Plan Restaurante',
      titulo: 'Tu plan vence en 5 días',
      contador: { valor: '5', unidad: 'días' },
      restante: null,
      cerrable: true,
    });
    expect(porVencer(1)?.titulo).toBe('Tu plan vence mañana');
    // El nombre viene del API: sirve para cualquier plan del catálogo.
    expect(
      avisoDeSuscripcion(
        suscripcion({
          plan: 'cafeteria',
          nombrePlan: 'Cafetería',
          diasRestantes: 3,
          estado: 'por_vencer',
        }),
        HOY,
      )?.etiqueta,
    ).toBe('Plan Cafetería');
    expect(porVencer(0)).toMatchObject({
      titulo: 'Tu plan vence hoy',
      contador: { valor: 'Hoy', unidad: 'vence' },
    });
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
      etiqueta: 'Plan vencido',
      titulo: 'Tu plan venció el 19 de noviembre',
      descripcion:
        'Tienes hasta el 22 de noviembre para pagar. Después, nadie del negocio podrá ingresar a Zenda.',
      contador: null,
      restante: null,
      cerrable: false,
    });
    expect(avisoDeSuscripcion({ ...vencida, enPrueba: true, cicloPago: null }, HOY)).toMatchObject({
      etiqueta: 'Prueba terminada',
      titulo: 'Tu prueba gratis terminó el 19 de noviembre',
    });
  });

  it('suspendida le dice a Zenda qué hacer según por qué se suspendió', () => {
    const porFecha = suscripcion({ diasRestantes: -10, estado: 'suspendida' });
    expect(avisoDeSuscripcion(porFecha, HOY)).toMatchObject({
      color: 'error',
      etiqueta: 'Cuenta suspendida',
      cerrable: false,
    });
    expect(avisoDeSuscripcion(porFecha, HOY)?.descripcion).toContain('Registra el pago');
    expect(avisoDeSuscripcion({ ...porFecha, suspendidaAMano: true }, HOY)?.descripcion).toContain(
      'Quita la suspensión',
    );
  });
});

describe('vigencia del plan en la configuración', () => {
  it('dice hasta cuándo va y cuántos días quedan', () => {
    const prueba = EN_PRUEBA;
    expect(vigenciaDelPlan(suscripcion({ ...prueba, diasRestantes: 29 }), HOY)).toBe(
      'Prueba gratis hasta el 19 de diciembre · quedan 29 días',
    );
    expect(vigenciaDelPlan(suscripcion({ ...prueba, diasRestantes: 1 }), HOY)).toBe(
      'Prueba gratis hasta el 19 de diciembre · queda 1 día',
    );
    expect(vigenciaDelPlan(suscripcion({ ...prueba, diasRestantes: 0 }), HOY)).toBe(
      'Prueba gratis hasta el 19 de diciembre · hoy es el último día',
    );
    expect(vigenciaDelPlan(suscripcion({}), HOY)).toBe('Pagado hasta el 19 de diciembre');
    expect(
      vigenciaDelPlan(
        suscripcion({ venceEl: '2026-11-23', diasRestantes: 3, estado: 'por_vencer' }),
        HOY,
      ),
    ).toBe('Pagado hasta el 23 de noviembre · vence en 3 días');
  });

  it('si venció, dice hasta cuándo puede pagar; si ya se suspendió, solo cuándo venció', () => {
    const vencida = suscripcion({
      venceEl: '2026-11-19',
      graciaHasta: '2026-11-22',
      diasRestantes: -1,
      estado: 'vencida',
    });
    expect(vigenciaDelPlan(vencida, HOY)).toBe(
      'Venció el 19 de noviembre · puedes pagar hasta el 22 de noviembre',
    );
    expect(vigenciaDelPlan({ ...vencida, diasRestantes: -10, estado: 'suspendida' }, HOY)).toBe(
      'Venció el 19 de noviembre',
    );
  });

  it('en la consola habla del negocio, no de quien lee', () => {
    const vencida = suscripcion({
      venceEl: '2026-11-19',
      graciaHasta: '2026-11-22',
      diasRestantes: -1,
      estado: 'vencida',
    });
    expect(vigenciaDelPlan(vencida, HOY, { deUnNegocio: true })).toBe(
      'Venció el 19 de noviembre · puede pagar hasta el 22 de noviembre',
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
    const anterior = {
      plan: 'restaurante',
      cicloPago: null,
      venceEl: '2026-12-19',
      suspendida: false,
      modulosAgregados: [],
      modulosQuitados: [],
      maxUsuarios: null,
      precioAcordado: null,
    };
    const nuevo = { ...anterior, cicloPago: 'mensual', venceEl: '2027-01-19', suspendida: true };

    expect(esSuscripcionGuardada(anterior)).toBe(true);
    expect(esSuscripcionGuardada('Nequi')).toBe(false);
    expect(esSuscripcionGuardada({ llave: 'x' })).toBe(false);
    expect(resumenDeSuscripcion(anterior, HOY)).toBe(
      'Restaurante en prueba, hasta el 19 de diciembre',
    );
    expect(resumenDeSuscripcion(nuevo, HOY)).toBe(
      'Restaurante mensual, hasta el 19 de enero de 2027, suspendida',
    );
  });

  it('dice en qué se diferencia del plan: módulos, usuarios y precio', () => {
    expect(
      resumenDeSuscripcion(
        {
          plan: 'esencial',
          cicloPago: 'mensual',
          venceEl: '2026-12-19',
          modulosAgregados: ['domicilios'],
          modulosQuitados: ['inventario'],
          maxUsuarios: 5,
          precioAcordado: '85000.00',
        },
        HOY,
      ),
    ).toBe(
      'Esencial mensual, hasta el 19 de diciembre (con Domicilios, sin Inventario, 5 usuarios, $\u00a085.000)',
    );
  });

  it('los registros de antes de los planes personalizados se siguen leyendo', () => {
    // Antes la prueba era un plan y no había ajustes.
    expect(
      resumenDeSuscripcion({ plan: 'prueba', cicloPago: null, venceEl: '2026-12-19' }, HOY),
    ).toBe('Prueba gratis, hasta el 19 de diciembre');
    // Un plan que no es de los de siempre sale con su clave.
    expect(
      resumenDeSuscripcion({ plan: 'cafeteria', cicloPago: 'anual', venceEl: '2026-12-19' }, HOY),
    ).toBe('cafeteria anual, hasta el 19 de diciembre');
  });
});
