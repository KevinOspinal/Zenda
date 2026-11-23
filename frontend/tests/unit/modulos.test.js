// @ts-check
// Pruebas de los módulos del plan en la app: qué se muestra según el plan del negocio (menú,
// inicio y "Esto viene en el plan…"), cómo se marca cada interruptor del plan personalizado,
// qué se envía al guardarlo y el aviso cuando Zenda cambia los módulos.
import { describe, expect, it } from 'vitest';
import {
  CLAVES_MODULOS,
  cambiosDeModulos,
  estadoDelModulo,
  modulosDelPlan,
  ordenarModulos,
  planQueLoIncluye,
  textoDeCambiosDeModulos,
  tieneModulo,
} from '../../app/utils/modulos.js';
import {
  inicioDe,
  moduloQueLeFalta,
  redireccionNecesaria,
  seccionesDe,
} from '../../app/utils/roles.js';
import { cambiosDelPlanPersonalizado, enlaceWhatsAppZenda } from '../../app/utils/suscripcion.js';
import { usoDelLimite } from '../../app/utils/usuarios.js';

const RESTAURANTE = ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes'];
const ESENCIAL = /** @type {string[]} */ ([]);

/** @param {import('../../app/utils/roles.js').Rol} rol @param {string[]} [modulos] */
const idsDeSecciones = (rol, modulos) => seccionesDe(rol, modulos).map((seccion) => seccion.id);

describe('qué tiene el negocio', () => {
  it('tiene un módulo si viene en su lista; sin lista (un API de antes de los planes), todos', () => {
    expect(tieneModulo(RESTAURANTE, 'inventario')).toBe(true);
    expect(tieneModulo(RESTAURANTE, 'auditoria')).toBe(false);
    expect(tieneModulo(undefined, 'auditoria')).toBe(true);
    expect(tieneModulo(null, 'auditoria')).toBe(true);
  });

  it('los módulos van siempre en el mismo orden, sin repetir', () => {
    expect(ordenarModulos(['reportes', 'domicilios', 'reportes', 'nuevo'])).toEqual([
      'domicilios',
      'reportes',
      'nuevo',
    ]);
    expect(CLAVES_MODULOS).toHaveLength(7);
  });

  it('el plan que trae un módulo es el más sencillo del catálogo que lo tiene', () => {
    const planes = [
      { clave: 'esencial', modulos: ESENCIAL },
      { clave: 'restaurante', modulos: RESTAURANTE },
      { clave: 'pro', modulos: [...RESTAURANTE, 'auditoria'] },
    ];
    expect(planQueLoIncluye(planes, 'inventario')?.clave).toBe('restaurante');
    expect(planQueLoIncluye(planes, 'auditoria')?.clave).toBe('pro');
    expect(planQueLoIncluye(planes, 'historial_caja')).toBeNull();
    // Con su plan: si un plan más completo lo trae, se ofrece; si el suyo ya lo trae (Zenda se
    // lo quitó a este negocio), no hay otro plan que ofrecerle.
    expect(planQueLoIncluye(planes, 'auditoria', 'restaurante')?.clave).toBe('pro');
    expect(planQueLoIncluye(planes, 'inventario', 'restaurante')).toBeNull();
    expect(planQueLoIncluye(planes, 'inventario', 'pro')).toBeNull();
  });
});

describe('navegación según el plan', () => {
  it('lo que el plan no trae sale del menú', () => {
    expect(idsDeSecciones('dueno', ESENCIAL)).not.toContain('reportes');
    expect(idsDeSecciones('dueno', ESENCIAL)).not.toContain('inventario');
    expect(idsDeSecciones('dueno', ESENCIAL)).not.toContain('auditoria');
    expect(idsDeSecciones('dueno', ESENCIAL)).toContain('caja');
    expect(idsDeSecciones('cajero', ESENCIAL)).toEqual(['caja', 'mesas', 'mostrador', 'perfil']);
    expect(idsDeSecciones('mesero', ESENCIAL)).toEqual(['mesas', 'pedidos', 'perfil']);
    expect(idsDeSecciones('administrador_zenda', ESENCIAL)).not.toContain('domiciliarios');
    expect(idsDeSecciones('administrador_zenda', ESENCIAL)).not.toContain('turnos');
  });

  it('con el módulo, la sección vuelve; sin lista de módulos, se ve todo', () => {
    expect(idsDeSecciones('dueno', RESTAURANTE)).toContain('reportes');
    expect(idsDeSecciones('dueno', RESTAURANTE)).not.toContain('auditoria');
    expect(idsDeSecciones('dueno')).toContain('auditoria');
  });

  it('la gerencia empieza en los reportes; sin el tablero del dueño, en la caja', () => {
    expect(inicioDe('dueno', RESTAURANTE)).toBe('/reportes');
    expect(inicioDe('dueno', ESENCIAL)).toBe('/caja');
    expect(inicioDe('administrador', ESENCIAL)).toBe('/caja');
    expect(inicioDe('administrador_zenda', ESENCIAL)).toBe('/caja');
    expect(inicioDe('mesero', ESENCIAL)).toBe('/mesas');
    expect(redireccionNecesaria({ ruta: '/', rol: 'dueno', modulos: ESENCIAL })).toBe('/caja');
  });

  it('una página de un módulo que no trae no redirige: dice cuál le falta', () => {
    expect(
      redireccionNecesaria({
        ruta: '/admin/inventario',
        seccion: 'inventario',
        rol: 'dueno',
        modulos: ESENCIAL,
      }),
    ).toBeNull();
    expect(moduloQueLeFalta('inventario', ESENCIAL)).toBe('inventario');
    expect(moduloQueLeFalta('turnos', RESTAURANTE)).toBe('historial_caja');
    expect(moduloQueLeFalta('inventario', RESTAURANTE)).toBeNull();
    expect(moduloQueLeFalta('caja', ESENCIAL)).toBeNull();
    expect(moduloQueLeFalta('inventario', undefined)).toBeNull();
  });
});

describe('plan personalizado', () => {
  it('los módulos del plan salen de los activos y los ajustes', () => {
    expect(
      modulosDelPlan(['inventario', 'reportes', 'auditoria'], {
        modulosAgregados: ['auditoria'],
        modulosQuitados: ['domicilios', 'avisos_mesero', 'clientes'],
      }),
    ).toEqual(RESTAURANTE);
  });

  it('cada interruptor dice si viene en el plan o si es un ajuste del negocio', () => {
    expect(estadoDelModulo(true, true)).toBe('del_plan');
    expect(estadoDelModulo(true, false)).toBe('quitado');
    expect(estadoDelModulo(false, true)).toBe('agregado');
    expect(estadoDelModulo(false, false)).toBe('fuera');
  });

  it('solo se envía lo que cambió; vacío vuelve a lo del plan', () => {
    const actual = {
      modulos: RESTAURANTE,
      ajustes: {
        modulosAgregados: [],
        modulosQuitados: [],
        maxUsuarios: 5,
        precioAcordado: '85000.00',
      },
    };

    // Sin cambios (el precio se compara como dinero y el orden de los módulos no importa).
    expect(
      cambiosDelPlanPersonalizado(actual, {
        modulos: [...RESTAURANTE].reverse(),
        maxUsuarios: '5',
        precioAcordado: '85000',
      }),
    ).toEqual({});

    // Apaga domicilios, enciende auditoría, quita el límite propio y cambia el precio.
    expect(
      cambiosDelPlanPersonalizado(actual, {
        modulos: ['auditoria', 'inventario', 'clientes', 'reportes', 'avisos_mesero'],
        maxUsuarios: '',
        precioAcordado: '90000',
      }),
    ).toEqual({
      modulos: ['avisos_mesero', 'inventario', 'clientes', 'reportes', 'auditoria'],
      maxUsuarios: null,
      precioAcordado: '90000',
    });

    // El campo numérico puede entregar un número; vaciar el precio vuelve al del plan.
    expect(
      cambiosDelPlanPersonalizado(actual, {
        modulos: RESTAURANTE,
        maxUsuarios: 8,
        precioAcordado: '',
      }),
    ).toEqual({ maxUsuarios: 8, precioAcordado: null });
  });
});

describe('cuando Zenda cambia los módulos', () => {
  it('se sabe qué se encendió y qué se apagó', () => {
    expect(cambiosDeModulos(RESTAURANTE, ['inventario', 'auditoria', 'reportes'])).toEqual({
      encendidos: ['auditoria'],
      apagados: ['domicilios', 'avisos_mesero', 'clientes'],
    });
  });

  it('el aviso lo dice en palabras; sin cambios, no hay aviso', () => {
    expect(textoDeCambiosDeModulos({ encendidos: ['inventario'], apagados: [] })).toBe(
      'Ahora tienes Inventario.',
    );
    expect(
      textoDeCambiosDeModulos({ encendidos: [], apagados: ['domicilios', 'clientes', 'reportes'] }),
    ).toBe('Domicilios, Clientes y Tablero del dueño ya no vienen en tu plan.');
    expect(textoDeCambiosDeModulos({ encendidos: ['auditoria'], apagados: ['clientes'] })).toBe(
      'Ahora tienes Auditoría. Clientes ya no viene en tu plan.',
    );
    expect(textoDeCambiosDeModulos({ encendidos: [], apagados: [] })).toBe('');
  });

  it('el dueño pide un módulo a Zenda por WhatsApp con el mensaje listo', () => {
    const enlace = enlaceWhatsAppZenda(
      { nombre: 'La Industria', nit: '900111222' },
      'agregar_modulo',
      'inventario',
    );
    expect(decodeURIComponent(enlace)).toContain(
      'soy de La Industria (NIT 900111222) y quiero agregar Inventario a mi plan de Zenda.',
    );
  });
});

describe('límite de usuarios', () => {
  /** @param {import('../../app/utils/roles.js').Rol} rol @param {boolean} [activo] */
  const cuenta = (rol, activo = true) => ({
    id: `${rol}-${activo}`,
    nombre: rol,
    email: `${rol}@x.test`,
    rol,
    activo,
    bloqueado: false,
  });
  const cuentas = [
    cuenta('administrador_zenda'),
    cuenta('dueno'),
    cuenta('cajero'),
    cuenta('mesero'),
    cuenta('mesero', false),
    cuenta('cocina'),
    cuenta('domiciliario'),
  ];

  it('cuentan los activos que atienden o administran; la cocina, los domiciliarios y Zenda no', () => {
    expect(usoDelLimite(cuentas, 10)).toEqual({ usados: 3, limite: 10, lleno: false });
    expect(usoDelLimite(cuentas, 3)).toEqual({ usados: 3, limite: 3, lleno: true });
    expect(usoDelLimite(cuentas, null)).toEqual({ usados: 3, limite: null, lleno: false });
  });
});
