// @ts-check
// Pruebas de las varias cajas de SuperZenda fuera de los componentes: qué caja se elige sola
// para un equipo, quién puede usar una caja, la revisión del monto de un retiro o un egreso, y
// el límite de cajas en los planes (la consola y el plan personalizado).
import { describe, expect, it } from 'vitest';
import { tienePlanPersonalizado } from '../../app/utils/consola.js';
import {
  cajaSugeridaParaElEquipo,
  datosDelMovimiento,
  nombreDelEgreso,
  problemaDelMontoDeCaja,
  puedeUsarLaCaja,
} from '../../app/utils/movimientosDeCaja.js';
import {
  cajasDelPlan,
  cambiaParaLosNegocios,
  cambiosDelPlan,
  datosDelFormularioDePlan,
  planNuevo,
  resumenDeCambiosDelPlan,
} from '../../app/utils/planesConsola.js';
import { cambiosDelPlanPersonalizado } from '../../app/utils/suscripcion.js';

/** Turno abierto por una persona, como lo entrega GET /cajas. */
const abiertaPor = (/** @type {string} */ id, nombre = 'Alguien') => ({
  id: `t-${id}`,
  abiertoEn: '2026-11-24T13:00:00.000Z',
  abiertoPor: { id, nombre },
});

const CAJA_1 = Object.freeze({ id: 'c1', nombre: 'Caja 1', activa: true, orden: 0, turno: null });
const CAJA_2 = Object.freeze({ id: 'c2', nombre: 'Caja 2', activa: true, orden: 1, turno: null });
const CAJA_3 = Object.freeze({ id: 'c3', nombre: 'Caja 3', activa: false, orden: 2, turno: null });

describe('la caja que se elige sola para un equipo', () => {
  it('es la que la persona tiene abierta, aunque haya varias', () => {
    const cajas = [CAJA_1, { ...CAJA_2, turno: abiertaPor('camilo') }];
    expect(cajaSugeridaParaElEquipo(cajas, 'camilo')?.id).toBe('c2');
  });

  it('con una sola caja activa, es esa; con varias y ninguna suya, se pregunta', () => {
    expect(cajaSugeridaParaElEquipo([CAJA_1, CAJA_3], 'camilo')?.id).toBe('c1');
    expect(cajaSugeridaParaElEquipo([CAJA_1, CAJA_2], 'camilo')).toBeNull();
    // La que abrió otra persona no cuenta como suya.
    expect(
      cajaSugeridaParaElEquipo([{ ...CAJA_1, turno: abiertaPor('diana') }, CAJA_2], 'camilo'),
    ).toBeNull();
    expect(cajaSugeridaParaElEquipo([], 'camilo')).toBeNull();
  });

  it('una caja desactivada no se elige, aunque la persona la tuviera abierta', () => {
    expect(
      cajaSugeridaParaElEquipo([{ ...CAJA_3, turno: abiertaPor('camilo') }], 'camilo'),
    ).toBeNull();
  });
});

describe('quién puede usar una caja', () => {
  it('un cajero usa una caja cerrada o la que él abrió, no la de otra persona', () => {
    const cajero = { usuarioId: 'camilo', autoriza: false };
    expect(puedeUsarLaCaja(CAJA_1, cajero)).toBe(true);
    expect(puedeUsarLaCaja({ ...CAJA_1, turno: abiertaPor('camilo') }, cajero)).toBe(true);
    expect(puedeUsarLaCaja({ ...CAJA_1, turno: abiertaPor('diana') }, cajero)).toBe(false);
  });

  it('el supervisor, el administrador y el dueño usan cualquiera', () => {
    const supervisor = { usuarioId: 'diana', autoriza: true };
    expect(puedeUsarLaCaja({ ...CAJA_1, turno: abiertaPor('camilo') }, supervisor)).toBe(true);
  });
});

describe('el monto de un retiro o un egreso', () => {
  it('hay que escribir cuánto, mayor que cero', () => {
    expect(problemaDelMontoDeCaja('', '100000')).toBe('Escribe cuánto');
    expect(problemaDelMontoDeCaja('0', '100000')).toBe('Escribe cuánto');
    expect(problemaDelMontoDeCaja('12.345', '100000')).toBe('Escribe cuánto');
  });

  it('no se saca más del efectivo que debe haber en el cajón (ni un centavo)', () => {
    expect(problemaDelMontoDeCaja('100000', '100000')).toBeNull();
    expect(problemaDelMontoDeCaja('100000.01', '100000')).toBe(
      'En el cajón debe haber $ 100.000: no se puede sacar más',
    );
    // Sin saber cuánto hay (todavía no llega el turno), lo revisa el API.
    expect(problemaDelMontoDeCaja('500000', null)).toBeNull();
  });
});

describe('cómo se llama cada movimiento según el negocio', () => {
  it('en un restaurante el egreso es un gasto; en SuperZenda sigue siendo egreso', () => {
    expect(datosDelMovimiento('egreso', 'restaurante')).toMatchObject({
      etiqueta: 'Gasto',
      enPapel: 'GASTO DE CAJA',
      motivoObligatorio: true,
    });
    expect(datosDelMovimiento('egreso', 'supermercado').etiqueta).toBe('Egreso');
    expect(datosDelMovimiento('retiro', 'restaurante').etiqueta).toBe('Retiro');
    expect(nombreDelEgreso('restaurante')).toEqual({ uno: 'gasto', varios: 'gastos' });
    expect(nombreDelEgreso('supermercado').varios).toBe('egresos');
  });
});

describe('el límite de cajas en los planes de la consola', () => {
  const SUPER = Object.freeze({
    clave: 'super',
    nombre: 'Super',
    descripcion: null,
    precioMensual: '150000',
    precioAnual: '1500000',
    maxUsuarios: 8,
    maxCajas: 4,
    modulos: ['inventario'],
    tipoNegocio: /** @type {const} */ ('supermercado'),
    archivado: false,
    orden: 1,
    negocios: 3,
    creadoEn: '2026-11-01T15:00:00.000Z',
    actualizadoEn: '2026-11-01T15:00:00.000Z',
  });

  it('se dice en palabras', () => {
    expect(cajasDelPlan(1)).toBe('1 caja');
    expect(cajasDelPlan(4)).toBe('Hasta 4 cajas');
    expect(cajasDelPlan(null)).toBe('Cajas ilimitadas');
  });

  it('un plan nuevo de SuperZenda lo envía; uno de restaurante, no', () => {
    const datos = {
      ...datosDelFormularioDePlan(null, 'supermercado'),
      nombre: 'Mini',
      clave: 'mini',
    };
    expect(planNuevo({ ...datos, maxCajas: '2' }).maxCajas).toBe(2);
    expect(planNuevo({ ...datos, cajasIlimitadas: true }).maxCajas).toBeNull();
    const restaurante = { ...datosDelFormularioDePlan(null, 'restaurante'), maxCajas: '3' };
    expect(planNuevo(restaurante)).not.toHaveProperty('maxCajas');
  });

  it('al editar, cambiarlo les llega a los negocios del plan', () => {
    const datos = datosDelFormularioDePlan(SUPER);
    expect(datos).toMatchObject({ cajasIlimitadas: false, maxCajas: 4 });
    expect(cambiosDelPlan(SUPER, datos)).toEqual({});

    const cambios = cambiosDelPlan(SUPER, { ...datos, maxCajas: '6' });
    expect(cambios).toEqual({ maxCajas: 6 });
    expect(cambiaParaLosNegocios(cambios)).toBe(true);
    expect(resumenDeCambiosDelPlan(SUPER, cambios)).toEqual(['Hasta 4 cajas → hasta 6 cajas']);
    expect(cambiosDelPlan(SUPER, { ...datos, cajasIlimitadas: true })).toEqual({ maxCajas: null });
  });
});

describe('el límite de cajas en el plan personalizado', () => {
  const SIN_AJUSTES = Object.freeze({
    modulosAgregados: [],
    modulosQuitados: [],
    maxUsuarios: null,
    maxCajas: null,
    precioAcordado: null,
  });
  const actual = { modulos: ['inventario'], ajustes: SIN_AJUSTES };
  const datos = { modulos: ['inventario'], maxUsuarios: '', precioAcordado: '' };

  it('un supermercado puede tener su propio límite; vacío vuelve al del plan', () => {
    expect(cambiosDelPlanPersonalizado(actual, { ...datos, maxCajas: '5' })).toEqual({
      maxCajas: 5,
    });
    expect(cambiosDelPlanPersonalizado(actual, { ...datos, maxCajas: '' })).toEqual({});
    const conLimite = { ...actual, ajustes: { ...SIN_AJUSTES, maxCajas: 5 } };
    expect(cambiosDelPlanPersonalizado(conLimite, { ...datos, maxCajas: '' })).toEqual({
      maxCajas: null,
    });
  });

  it('un restaurante no lo trae en el formulario y no se envía', () => {
    expect(cambiosDelPlanPersonalizado(actual, datos)).toEqual({});
  });

  it('un límite de cajas propio es un plan personalizado', () => {
    expect(tienePlanPersonalizado({ ajustes: { ...SIN_AJUSTES } })).toBe(false);
    expect(tienePlanPersonalizado({ ajustes: { ...SIN_AJUSTES, maxCajas: 6 } })).toBe(true);
  });
});
