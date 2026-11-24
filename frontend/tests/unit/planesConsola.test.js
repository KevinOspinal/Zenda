// @ts-check
// Pruebas de la lógica de los planes en la consola de Zenda: la clave que se sugiere, el
// precio anual de costumbre, qué cambió en el formulario y qué les llega a los negocios.
import { describe, expect, it } from 'vitest';
import {
  cambiaParaLosNegocios,
  cambiosDelPlan,
  claveDesdeNombre,
  cuantosNegocios,
  datosDelFormularioDePlan,
  planNuevo,
  precioAnualSugerido,
  resumenDeCambiosDelPlan,
  usuariosDelPlan,
} from '../../app/utils/planesConsola.js';

/** Un plan como lo entrega GET /plataforma/planes. */
const RESTAURANTE = Object.freeze({
  clave: 'restaurante',
  nombre: 'Restaurante',
  descripcion: 'Restaurantes con meseros, cocina y domicilios',
  precioMensual: '120000',
  precioAnual: '1200000',
  maxUsuarios: 10,
  modulos: ['domicilios', 'avisos_mesero', 'inventario'],
  archivado: false,
  orden: 2,
  negocios: 12,
  creadoEn: '2026-11-01T15:00:00.000Z',
  actualizadoEn: '2026-11-01T15:00:00.000Z',
});

describe('clave del plan', () => {
  it('se sugiere con el nombre: minúsculas, sin tildes y con _', () => {
    expect(claveDesdeNombre('Cafetería')).toBe('cafeteria');
    expect(claveDesdeNombre('  Plan Café 2  ')).toBe('plan_cafe_2');
    expect(claveDesdeNombre('Pro + Domicilios!')).toBe('pro_domicilios');
    expect(claveDesdeNombre('Año Ñandú')).toBe('ano_nandu');
  });

  it('siempre empieza por una letra y no pasa de 40 caracteres', () => {
    expect(claveDesdeNombre('2026 especial')).toBe('plan_2026_especial');
    const larga = claveDesdeNombre('Un nombre de plan muy pero muy largo para una clave');
    expect(larga.length).toBeLessThanOrEqual(40);
    expect(larga.endsWith('_')).toBe(false);
    expect(claveDesdeNombre('¡¿?!')).toBe('');
  });
});

describe('formulario del plan', () => {
  it('vacío para crear, lleno para editar', () => {
    expect(datosDelFormularioDePlan(null)).toMatchObject({
      nombre: '',
      clave: '',
      ilimitados: false,
      maxUsuarios: '',
      modulos: [],
    });
    expect(datosDelFormularioDePlan({ ...RESTAURANTE, precioMensual: '120000.00' })).toEqual({
      nombre: 'Restaurante',
      clave: 'restaurante',
      descripcion: 'Restaurantes con meseros, cocina y domicilios',
      precioMensual: '120000',
      precioAnual: '1200000',
      ilimitados: false,
      maxUsuarios: 10,
      cajasIlimitadas: false,
      maxCajas: '',
      modulos: ['domicilios', 'avisos_mesero', 'inventario'],
      tipoNegocio: 'restaurante',
    });
    // Un plan nuevo es del tipo que se pide; uno guardado conserva el suyo.
    expect(datosDelFormularioDePlan(null, 'supermercado').tipoNegocio).toBe('supermercado');
    expect(
      datosDelFormularioDePlan({ ...RESTAURANTE, tipoNegocio: 'supermercado' }, 'restaurante')
        .tipoNegocio,
    ).toBe('supermercado');
    expect(datosDelFormularioDePlan({ ...RESTAURANTE, maxUsuarios: null })).toMatchObject({
      ilimitados: true,
      maxUsuarios: '',
    });
  });

  it('sugiere el precio anual de 10 meses', () => {
    expect(precioAnualSugerido('120000')).toBe('1200000');
    expect(precioAnualSugerido('85000.50')).toBe('850005');
    expect(precioAnualSugerido('')).toBe('');
    expect(precioAnualSugerido('12,5')).toBe('');
  });

  it('un plan nuevo va con sus módulos en orden y sin descripción si está vacía', () => {
    expect(
      planNuevo({
        nombre: ' Cafetería ',
        clave: 'cafeteria',
        descripcion: '  ',
        precioMensual: '70000',
        precioAnual: '700000',
        ilimitados: false,
        maxUsuarios: '3',
        modulos: ['reportes', 'clientes'],
      }),
    ).toEqual({
      clave: 'cafeteria',
      nombre: 'Cafetería',
      precioMensual: '70000',
      precioAnual: '700000',
      maxUsuarios: 3,
      modulos: ['clientes', 'reportes'],
    });
  });
});

describe('cambios del plan', () => {
  const sinCambios = () => datosDelFormularioDePlan(RESTAURANTE);

  it('sin tocar nada, no hay cambios (los precios se comparan como dinero)', () => {
    expect(cambiosDelPlan({ ...RESTAURANTE, precioMensual: '120000.00' }, sinCambios())).toEqual(
      {},
    );
    // El orden de los módulos no importa.
    expect(
      cambiosDelPlan(RESTAURANTE, {
        ...sinCambios(),
        modulos: ['inventario', 'domicilios', 'avisos_mesero'],
      }),
    ).toEqual({});
  });

  it('envía solo lo que cambió', () => {
    expect(
      cambiosDelPlan(RESTAURANTE, {
        ...sinCambios(),
        precioMensual: '130000',
        ilimitados: true,
        modulos: ['domicilios', 'avisos_mesero', 'inventario', 'reportes'],
      }),
    ).toEqual({
      precioMensual: '130000',
      maxUsuarios: null,
      modulos: ['domicilios', 'avisos_mesero', 'inventario', 'reportes'],
    });
    // Borrar la descripción la deja en null.
    expect(cambiosDelPlan(RESTAURANTE, { ...sinCambios(), descripcion: ' ' })).toEqual({
      descripcion: null,
    });
  });

  it('la descripción no les llega a los negocios; lo demás sí', () => {
    expect(cambiaParaLosNegocios({ descripcion: 'Otra' })).toBe(false);
    expect(cambiaParaLosNegocios({})).toBe(false);
    expect(cambiaParaLosNegocios({ nombre: 'Restaurante Plus' })).toBe(true);
    expect(cambiaParaLosNegocios({ maxUsuarios: null })).toBe(true);
    expect(cambiaParaLosNegocios({ modulos: [] })).toBe(true);
  });

  it('dice qué les llega, en frases', () => {
    expect(
      resumenDeCambiosDelPlan(RESTAURANTE, {
        nombre: 'Restaurante Plus',
        precioMensual: '130000',
        maxUsuarios: 15,
        modulos: ['domicilios', 'avisos_mesero', 'reportes'],
      }),
    ).toEqual([
      'Nombre: Restaurante → Restaurante Plus',
      'Precio mensual: $ 120.000 → $ 130.000',
      'Hasta 10 usuarios → hasta 15 usuarios',
      'Se enciende Tablero del dueño',
      'Se apaga Inventario',
    ]);
    expect(resumenDeCambiosDelPlan(RESTAURANTE, { maxUsuarios: null })).toEqual([
      'Hasta 10 usuarios → usuarios ilimitados',
    ]);
  });

  it('textos de usuarios y negocios', () => {
    expect(usuariosDelPlan(null)).toBe('Usuarios ilimitados');
    expect(usuariosDelPlan(3)).toBe('Hasta 3 usuarios');
    expect(cuantosNegocios(1)).toBe('1 negocio');
    expect(cuantosNegocios(0)).toBe('0 negocios');
  });
});
