// @ts-check
// Pruebas de la lógica de la consola de Zenda: qué rutas son suyas, a dónde lleva a cada quien,
// los mensajes de su ingreso y la lista y la ficha de los negocios.
import { describe, expect, it } from 'vitest';
import {
  INGRESO_CONSOLA,
  INICIO_CONSOLA,
  MENSAJES_CONSOLA,
  conteoDeNegociosPorEstado,
  esRutaDeConsola,
  estaEnLaSeccion,
  filtrarNegocios,
  lineasDelMovimiento,
  mensajeDelIngresoAConsola,
  motivoDelCierreDeConsola,
  precioDelNegocio,
  redireccionDeConsola,
  tienePlanPersonalizado,
  usoDeUsuarios,
} from '../../app/utils/consola.js';
import { ErrorApi } from '../../app/utils/errores.js';

/**
 * @param {number} status
 * @param {string} codigo
 */
const errorApi = (status, codigo) =>
  new ErrorApi({ status, codigo, mensaje: `mensaje de ${codigo}` });

describe('rutas de la consola', () => {
  it('son /consola y lo que está debajo, nada más', () => {
    expect(esRutaDeConsola('/consola')).toBe(true);
    expect(esRutaDeConsola('/consola/negocios/123')).toBe(true);
    expect(esRutaDeConsola('/consolas')).toBe(false);
    expect(esRutaDeConsola('/admin/configuracion')).toBe(false);
  });

  it('una página interna está en su sección, pero no en otra que empiece igual', () => {
    expect(estaEnLaSeccion('/consola/negocios', '/consola/negocios')).toBe(true);
    expect(estaEnLaSeccion('/consola/negocios/abc', '/consola/negocios')).toBe(true);
    expect(estaEnLaSeccion('/admin/mesas', '/admin/me')).toBe(false);
  });
});

describe('a dónde lleva la consola', () => {
  it('sin sesión de la consola, solo se ve su ingreso', () => {
    expect(redireccionDeConsola({ ruta: '/consola/planes', activa: false })).toBe(INGRESO_CONSOLA);
    expect(redireccionDeConsola({ ruta: INGRESO_CONSOLA, publica: true, activa: false })).toBe(
      null,
    );
  });

  it('con sesión, el ingreso y la raíz llevan a los negocios', () => {
    expect(redireccionDeConsola({ ruta: INGRESO_CONSOLA, publica: true, activa: true })).toBe(
      INICIO_CONSOLA,
    );
    expect(redireccionDeConsola({ ruta: '/consola', activa: true })).toBe(INICIO_CONSOLA);
    expect(redireccionDeConsola({ ruta: '/consola/historial', activa: true })).toBe(null);
  });
});

describe('mensajes del ingreso a la consola', () => {
  it('sin NIT: "correo o contraseña", y la consola apagada lo dice', () => {
    expect(mensajeDelIngresoAConsola(errorApi(401, 'CREDENCIALES_INVALIDAS'))).toBe(
      'Correo o contraseña incorrectos.',
    );
    expect(mensajeDelIngresoAConsola(errorApi(404, 'NOT_FOUND'))).toBe(
      MENSAJES_CONSOLA.NO_DISPONIBLE,
    );
  });

  it('los demás errores conservan su mensaje amable', () => {
    expect(mensajeDelIngresoAConsola(errorApi(423, 'CUENTA_BLOQUEADA'))).toBe(
      'mensaje de CUENTA_BLOQUEADA',
    );
    expect(mensajeDelIngresoAConsola('raro')).toBe(
      'Algo salió mal de nuestro lado. Intenta de nuevo.',
    );
  });

  it('una sesión que llegó a su hora terminó por el tiempo; antes, porque se cerró', () => {
    const ahora = Date.parse('2026-11-24T12:00:00Z');

    expect(motivoDelCierreDeConsola('2026-11-24T11:59:00Z', ahora)).toBe(
      MENSAJES_CONSOLA.SESION_VENCIDA,
    );
    expect(motivoDelCierreDeConsola('2026-11-24T20:00:00Z', ahora)).toBe(
      MENSAJES_CONSOLA.SESION_TERMINADA,
    );
    expect(motivoDelCierreDeConsola(null, ahora)).toBe(MENSAJES_CONSOLA.SESION_TERMINADA);
  });
});

const HOY = '2026-11-23';

const SIN_AJUSTES = Object.freeze({
  modulosAgregados: [],
  modulosQuitados: [],
  maxUsuarios: null,
  precioAcordado: null,
});

/**
 * Un negocio como lo entrega GET /plataforma/negocios.
 * @param {string} nombre
 * @param {string} nit
 * @param {import('../../app/utils/suscripcion.js').Suscripcion['estado']} estado
 * @param {string | null} [ciudad]
 * @returns {import('../../app/utils/consola.js').NegocioDeLaConsola}
 */
const negocio = (nombre, nit, estado, ciudad = null) => ({
  id: nit,
  nombre,
  nit,
  ciudad,
  creadoEn: '2026-11-01T15:00:00.000Z',
  suscripcion: {
    plan: 'restaurante',
    nombrePlan: 'Restaurante',
    enPrueba: estado === 'prueba',
    cicloPago: estado === 'prueba' ? null : 'mensual',
    precio: '120000',
    venceEl: '2026-12-19',
    graciaHasta: '2026-12-22',
    diasRestantes: 26,
    suspendidaAMano: false,
    estado,
    ajustes: { ...SIN_AJUSTES },
  },
  modulos: [],
  maxUsuarios: 10,
  usuarios: { usados: 3, limite: 10 },
});

const NEGOCIOS = [
  negocio('La Industria', '900111222', 'al_dia', 'Medellín'),
  negocio('Fogón Andino', '900555777', 'prueba', 'Bogotá'),
  negocio('Café Sabana', '901234567', 'vencida', 'Cali'),
  negocio('Panadería Belén', '900987654', 'vencida'),
];

describe('lista de negocios', () => {
  it('cuenta cuántos hay en cada estado, también los que no tienen ninguno', () => {
    expect(conteoDeNegociosPorEstado(NEGOCIOS)).toEqual({
      prueba: 1,
      al_dia: 1,
      por_vencer: 0,
      vencida: 2,
      suspendida: 0,
    });
  });

  it('filtra por estado', () => {
    const vencidos = filtrarNegocios(NEGOCIOS, { estado: 'vencida' });
    expect(vencidos.map((uno) => uno.nombre)).toEqual(['Café Sabana', 'Panadería Belén']);
    expect(filtrarNegocios(NEGOCIOS, { estado: null })).toHaveLength(4);
  });

  it('busca por nombre o ciudad sin importar tildes, y por el inicio del NIT', () => {
    const nombres = (/** @type {string} */ busqueda) =>
      filtrarNegocios(NEGOCIOS, { busqueda }).map((uno) => uno.nombre);
    expect(nombres('fogon')).toEqual(['Fogón Andino']);
    expect(nombres('MEDELLIN')).toEqual(['La Industria']);
    expect(nombres('9005')).toEqual(['Fogón Andino']);
    // El NIT con puntos, como suele escribirse.
    expect(nombres('900.111')).toEqual(['La Industria']);
    // Los números del medio del NIT no cuentan.
    expect(nombres('555')).toEqual([]);
    expect(nombres('  ')).toHaveLength(4);
  });

  it('combina el estado y la búsqueda', () => {
    expect(filtrarNegocios(NEGOCIOS, { estado: 'vencida', busqueda: 'cafe' })).toHaveLength(1);
    expect(filtrarNegocios(NEGOCIOS, { estado: 'prueba', busqueda: 'cafe' })).toHaveLength(0);
  });
});

describe('usuarios de un negocio', () => {
  it('dice cuántos usa de su límite y cuánto se llena la barra', () => {
    expect(usoDeUsuarios({ usados: 4, limite: 10 })).toEqual({
      texto: '4 de 10',
      porcentaje: 40,
      lleno: false,
      pasado: false,
    });
    expect(usoDeUsuarios({ usados: 10, limite: 10 })).toMatchObject({ lleno: true, pasado: false });
  });

  it('pasado del límite (Zenda se lo bajó), la barra no se sale', () => {
    expect(usoDeUsuarios({ usados: 12, limite: 10 })).toEqual({
      texto: '12 de 10',
      porcentaje: 100,
      lleno: true,
      pasado: true,
    });
  });

  it('sin límite, no hay barra que llenar', () => {
    expect(usoDeUsuarios({ usados: 7, limite: null })).toEqual({
      texto: '7 · ilimitados',
      porcentaje: 0,
      lleno: false,
      pasado: false,
    });
  });
});

describe('plan de un negocio', () => {
  it('es personalizado si algo cambia de su plan', () => {
    expect(tienePlanPersonalizado({ ajustes: { ...SIN_AJUSTES } })).toBe(false);
    expect(
      tienePlanPersonalizado({ ajustes: { ...SIN_AJUSTES, modulosAgregados: ['domicilios'] } }),
    ).toBe(true);
    expect(
      tienePlanPersonalizado({ ajustes: { ...SIN_AJUSTES, modulosQuitados: ['inventario'] } }),
    ).toBe(true);
    expect(tienePlanPersonalizado({ ajustes: { ...SIN_AJUSTES, maxUsuarios: 5 } })).toBe(true);
    expect(tienePlanPersonalizado({ ajustes: { ...SIN_AJUSTES, precioAcordado: '85000' } })).toBe(
      true,
    );
  });

  it('dice cuánto paga y cada cuánto', () => {
    expect(precioDelNegocio({ precio: '120000', cicloPago: 'mensual' })).toBe(
      '$\u00a0120.000 al mes',
    );
    expect(precioDelNegocio({ precio: '1200000', cicloPago: 'anual' })).toBe(
      '$\u00a01.200.000 al año',
    );
    // En la prueba, lo que pagaría al mes.
    expect(precioDelNegocio({ precio: '120000', cicloPago: null })).toBe('$\u00a0120.000 al mes');
  });
});

describe('historia del plan en la ficha', () => {
  const anterior = {
    plan: 'restaurante',
    cicloPago: null,
    venceEl: '2026-12-19',
    suspendida: false,
    ...SIN_AJUSTES,
  };

  it('un pago: el plan de antes, el de ahora y la nota', () => {
    const nuevo = { ...anterior, cicloPago: 'mensual', venceEl: '2027-01-19' };
    expect(lineasDelMovimiento({ anterior, nuevo, nota: 'Nequi, $120.000' }, HOY)).toEqual([
      { nombre: 'Antes', valor: 'Restaurante en prueba, hasta el 19 de diciembre' },
      { nombre: 'Ahora', valor: 'Restaurante mensual, hasta el 19 de enero de 2027' },
      { nombre: 'Nota', valor: 'Nequi, $120.000' },
    ]);
  });

  it('la creación: el plan que prueba y su dueño', () => {
    expect(
      lineasDelMovimiento({
        nombre: 'Fogón Andino',
        nit: '900555777',
        plan: 'pro',
        dueno: { id: 'u1', nombre: 'Ana Rojas', email: 'ana@fogon.co' },
      }),
    ).toEqual([
      { nombre: 'Plan que prueba', valor: 'Pro' },
      { nombre: 'Dueño', valor: 'Ana Rojas (ana@fogon.co)' },
    ]);
  });

  it('sin detalle o con datos que no conoce, no muestra nada', () => {
    expect(lineasDelMovimiento(null)).toEqual([]);
    expect(lineasDelMovimiento({ anterior: 'algo', nota: '' })).toEqual([]);
  });
});
