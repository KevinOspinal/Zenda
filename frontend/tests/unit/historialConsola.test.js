// @ts-check
// Pruebas de la lógica del historial de la consola de Zenda: la frase de cada registro, a dónde
// lleva, cómo se agrupa por día y el detalle con lo de antes y lo de ahora.
import { describe, expect, it } from 'vitest';
import {
  agruparHistorialPorDia,
  aparienciaDelRegistro,
  cuentasDelHistorial,
  enlaceDelRegistro,
  lineasDelRegistro,
  queSeHizo,
  sobreQueDelRegistro,
  tituloDelDia,
} from '../../app/utils/historialConsola.js';

const HOY = '2026-11-23';

/**
 * Un registro como lo entrega GET /plataforma/historial.
 * @param {Partial<import('../../app/utils/historialConsola.js').RegistroDelHistorial>} cambios
 * @returns {import('../../app/utils/historialConsola.js').RegistroDelHistorial}
 */
const registro = (cambios) => ({
  id: '1',
  fecha: '2026-11-23T15:00:00.000Z',
  accion: 'registrar_pago_suscripcion',
  entidad: 'tenants',
  entidadId: 'n1',
  entidadNombre: 'La Industria',
  detalle: null,
  cuenta: { id: 'z1', nombre: 'Kevin Acevedo' },
  ...cambios,
});

describe('frase de cada registro', () => {
  it('dice qué hizo la cuenta de Zenda', () => {
    expect(queSeHizo(registro({}))).toBe('registró un pago de');
    expect(queSeHizo(registro({ accion: 'crear_negocio' }))).toBe('creó el negocio');
    expect(queSeHizo(registro({ accion: 'cambiar_suscripcion' }))).toBe('cambió el plan de');
    expect(queSeHizo(registro({ accion: 'crear_plan' }))).toBe('creó el plan');
    expect(
      queSeHizo(registro({ accion: 'editar_plan', detalle: { antes: {}, despues: {} } })),
    ).toBe('editó el plan');
  });

  it('archivar y volver a ofrecer un plan se dicen así', () => {
    const archivo = (/** @type {boolean} */ archivado) =>
      registro({
        accion: 'editar_plan',
        detalle: { antes: { archivado: !archivado }, despues: { archivado } },
      });
    expect(queSeHizo(archivo(true))).toBe('archivó el plan');
    expect(queSeHizo(archivo(false))).toBe('volvió a ofrecer el plan');
  });

  it('las cuentas de Zenda se crean y se cambian en el servidor', () => {
    expect(queSeHizo(registro({ accion: 'crear_cuenta_zenda' }))).toBe(
      'recibió su cuenta de Zenda',
    );
    expect(
      queSeHizo(registro({ accion: 'cambiar_cuenta_zenda', detalle: { cambio: 'desactivar' } })),
    ).toBe('quedó con su cuenta desactivada');
    expect(
      queSeHizo(registro({ accion: 'cambiar_cuenta_zenda', detalle: { cambio: 'contrasena' } })),
    ).toBe('cambió su contraseña');
  });

  it('cada tipo tiene su apariencia; uno desconocido no rompe la pantalla', () => {
    expect(aparienciaDelRegistro('crear_plan').etiqueta).toBe('Plan creado');
    expect(aparienciaDelRegistro('registrar_pago_suscripcion').etiqueta).toBe(
      'Pago del plan de Zenda',
    );
    expect(aparienciaDelRegistro('algo_nuevo')).toEqual({
      etiqueta: 'algo_nuevo',
      color: 'neutral',
      icono: 'i-lucide-history',
    });
  });
});

describe('a dónde lleva cada registro', () => {
  it('un negocio, a su ficha; un plan, a los planes', () => {
    expect(enlaceDelRegistro(registro({}))).toBe('/consola/negocios/n1');
    expect(
      enlaceDelRegistro(registro({ entidad: 'planes', entidadId: 'pro', entidadNombre: 'Pro' })),
    ).toBe('/consola/planes');
  });

  it('nada si ya no existe o si es una cuenta de Zenda', () => {
    expect(enlaceDelRegistro(registro({ entidadNombre: null }))).toBeNull();
    expect(enlaceDelRegistro(registro({ entidad: 'cuentas_zenda', entidadId: 'z1' }))).toBeNull();
  });
});

describe('sobre qué fue cada registro', () => {
  it('el nombre de lo afectado', () => {
    expect(sobreQueDelRegistro(registro({}))).toBe('La Industria');
  });

  it('si ya no existe, el nombre que quedó en el registro', () => {
    expect(
      sobreQueDelRegistro(
        registro({ accion: 'crear_negocio', entidadNombre: null, detalle: { nombre: 'Cerrado' } }),
      ),
    ).toBe('Cerrado (ya no existe)');
    expect(
      sobreQueDelRegistro(
        registro({
          accion: 'crear_plan',
          entidad: 'planes',
          entidadId: 'cafeteria',
          entidadNombre: null,
          detalle: { plan: { nombre: 'Cafetería' } },
        }),
      ),
    ).toBe('Cafetería (ya no existe)');
    expect(
      sobreQueDelRegistro(
        registro({ entidad: 'planes', entidadId: 'viejo', entidadNombre: null, detalle: null }),
      ),
    ).toBe('viejo (ya no existe)');
    expect(sobreQueDelRegistro(registro({ entidadNombre: null }))).toBe('(ya no existe)');
  });

  it('la cuenta de Zenda que se creó sola no se nombra dos veces', () => {
    const cuenta = { id: 'z2', nombre: 'Sara' };
    expect(
      sobreQueDelRegistro(
        registro({ entidad: 'cuentas_zenda', entidadId: 'z2', entidadNombre: 'Sara', cuenta }),
      ),
    ).toBeNull();
  });
});

describe('historial por día', () => {
  it('nombra los días como se dicen', () => {
    expect(tituloDelDia('2026-11-23', HOY)).toBe('Hoy');
    expect(tituloDelDia('2026-11-22', HOY)).toBe('Ayer');
    expect(tituloDelDia('2026-11-20', HOY)).toBe('viernes 20 de noviembre');
    expect(tituloDelDia('2025-12-31', HOY)).toBe('miércoles 31 de diciembre de 2025');
    // Ayer de un primero de mes es el último del mes anterior.
    expect(tituloDelDia('2026-11-30', '2026-12-01')).toBe('Ayer');
  });

  it('agrupa por día en Colombia, en el orden en que llegan', () => {
    const dias = agruparHistorialPorDia(
      [
        registro({ id: 'a', fecha: '2026-11-23T15:00:00.000Z' }),
        // Las 2 a. m. del 23 en UTC son las 9 p. m. del 22 en Colombia.
        registro({ id: 'b', fecha: '2026-11-23T02:00:00.000Z' }),
        registro({ id: 'c', fecha: '2026-11-22T14:00:00.000Z' }),
        registro({ id: 'd', fecha: '2026-11-20T14:00:00.000Z' }),
      ],
      HOY,
    );
    expect(dias.map((dia) => [dia.titulo, dia.registros.map((uno) => uno.id)])).toEqual([
      ['Hoy', ['a']],
      ['Ayer', ['b', 'c']],
      ['viernes 20 de noviembre', ['d']],
    ]);
  });

  it('las cuentas para el filtro, sin repetir y por nombre', () => {
    expect(
      cuentasDelHistorial([
        registro({ cuenta: { id: 'z2', nombre: 'Sara' } }),
        registro({}),
        registro({ cuenta: { id: 'z2', nombre: 'Sara' } }),
      ]),
    ).toEqual([
      { id: 'z1', nombre: 'Kevin Acevedo' },
      { id: 'z2', nombre: 'Sara' },
    ]);
  });
});

describe('detalle de un registro', () => {
  it('un plan editado: cada campo con lo de antes y lo de ahora, y los módulos que cambian', () => {
    expect(
      lineasDelRegistro(
        registro({
          accion: 'editar_plan',
          detalle: {
            antes: {
              precioMensual: '120000',
              maxUsuarios: 10,
              modulos: ['domicilios', 'inventario'],
              descripcion: null,
            },
            despues: {
              precioMensual: '130000',
              maxUsuarios: null,
              modulos: ['domicilios', 'reportes'],
              descripcion: 'Restaurantes',
            },
          },
        }),
      ),
    ).toEqual([
      { nombre: 'Para quién es', antes: '—', ahora: 'Restaurantes' },
      { nombre: 'Precio mensual', antes: '$ 120.000', ahora: '$ 130.000' },
      { nombre: 'Usuarios', antes: 'Hasta 10 usuarios', ahora: 'Usuarios ilimitados' },
      { nombre: 'Módulos', valor: 'Se enciende Tablero del dueño. Se apaga Inventario' },
    ]);
  });

  it('archivar un plan: su estado antes y ahora', () => {
    expect(
      lineasDelRegistro({
        accion: 'editar_plan',
        detalle: { antes: { archivado: false }, despues: { archivado: true } },
      }),
    ).toEqual([{ nombre: 'Estado', antes: 'Se ofrece', ahora: 'Archivado' }]);
  });

  it('un plan creado: precios, usuarios y módulos', () => {
    expect(
      lineasDelRegistro({
        accion: 'crear_plan',
        detalle: {
          plan: {
            clave: 'cafeteria',
            nombre: 'Cafetería',
            precioMensual: '70000',
            precioAnual: '700000',
            maxUsuarios: 3,
            modulos: [],
          },
        },
      }),
    ).toEqual([
      { nombre: 'Precio mensual', valor: '$ 70.000' },
      { nombre: 'Precio anual', valor: '$ 700.000' },
      { nombre: 'Usuarios', valor: 'Hasta 3 usuarios' },
      { nombre: 'Módulos', valor: 'Solo lo básico' },
    ]);
  });

  it('un negocio creado: su NIT, el plan que prueba y su dueño', () => {
    expect(
      lineasDelRegistro({
        accion: 'crear_negocio',
        detalle: {
          nombre: 'Fogón Andino',
          nit: '900555777',
          plan: 'restaurante',
          dueno: { id: 'u1', nombre: 'Ana Rojas', email: 'ana@fogon.test' },
        },
      }),
    ).toEqual([
      { nombre: 'NIT', valor: '900555777' },
      { nombre: 'Plan que prueba', valor: 'Restaurante' },
      { nombre: 'Dueño', valor: 'Ana Rojas (ana@fogon.test)' },
    ]);
  });

  it('un pago: el plan de antes, el de ahora y la nota', () => {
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
    expect(
      lineasDelRegistro(
        {
          accion: 'registrar_pago_suscripcion',
          detalle: {
            anterior,
            nuevo: { ...anterior, cicloPago: 'mensual', venceEl: '2027-01-19' },
            nota: 'Nequi',
          },
        },
        HOY,
      ),
    ).toEqual([
      { nombre: 'Antes', valor: 'Restaurante en prueba, hasta el 19 de diciembre' },
      { nombre: 'Ahora', valor: 'Restaurante mensual, hasta el 19 de enero de 2027' },
      { nombre: 'Nota', valor: 'Nequi' },
    ]);
  });

  it('una cuenta de Zenda: su correo y que se hizo en el servidor', () => {
    expect(
      lineasDelRegistro({
        accion: 'crear_cuenta_zenda',
        detalle: {
          nombre: 'Sara',
          email: 'sara@zenda.co',
          origen: 'scripts/crear-cuenta-zenda.js',
        },
      }),
    ).toEqual([
      { nombre: 'Correo', valor: 'sara@zenda.co' },
      { nombre: 'Desde', valor: 'El servidor (script de cuentas de Zenda)' },
    ]);
    expect(lineasDelRegistro({ accion: 'crear_plan', detalle: null })).toEqual([]);
  });
});
