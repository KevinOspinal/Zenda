// @ts-check
// Pruebas de los dos tipos de negocio: Zenda (restaurantes) y SuperZenda (supermercados). Lo
// que es de un solo tipo debe coincidir con el backend (src/config/nichos.js y modulos.js).
import { describe, expect, it } from 'vitest';
import { esModuloDelNicho, modulosDelNicho } from '../../app/utils/modulos.js';
import {
  NICHOS,
  PLAN_INICIAL,
  TIPOS_NEGOCIO,
  datosDelNicho,
  esPlanInicial,
  marcaDelNicho,
  rolDelNicho,
} from '../../app/utils/nichos.js';
import { planesDelNicho } from '../../app/utils/planesConsola.js';
import {
  esSeccionDelNicho,
  inicioDe,
  redireccionNecesaria,
  seccionesDe,
  SECCIONES,
} from '../../app/utils/roles.js';
import { enlaceWhatsAppZenda } from '../../app/utils/suscripcion.js';
import { descripcionDelRol, pantallasDeRol, rolesAsignablesDe } from '../../app/utils/usuarios.js';
import { filtrarNegocios, negociosDelNicho } from '../../app/utils/consola.js';

/**
 * @param {import('../../app/utils/roles.js').Rol} rol
 * @param {string} [tipo]
 */
const idsDeSecciones = (rol, tipo) => seccionesDe(rol, undefined, tipo).map((s) => s.id);

describe('las dos marcas', () => {
  it('cada tipo tiene su marca, y uno desconocido (o ninguno) es un restaurante', () => {
    expect(TIPOS_NEGOCIO).toEqual(['restaurante', 'supermercado']);
    expect(marcaDelNicho('restaurante')).toBe('Zenda');
    expect(marcaDelNicho('supermercado')).toBe('SuperZenda');
    expect(marcaDelNicho(undefined)).toBe('Zenda');
    expect(marcaDelNicho('ferreteria')).toBe('Zenda');
    expect(datosDelNicho('supermercado').descripcion).toBe(
      'Supermercados y minimercados de 3 a 4 cajas',
    );
    expect(NICHOS.supermercado.lema).toContain('supermercado');
  });

  it('el plan inicial de cada tipo, como en el backend', () => {
    expect(PLAN_INICIAL).toEqual({ restaurante: 'restaurante', supermercado: 'super' });
    expect(esPlanInicial('super')).toBe(true);
    expect(esPlanInicial('restaurante')).toBe(true);
    expect(esPlanInicial('super_pro')).toBe(false);
  });
});

describe('roles por tipo de negocio', () => {
  it('un supermercado no tiene meseros ni cocina, y un restaurante no tiene supervisor', () => {
    expect(rolDelNicho('mesero', 'supermercado')).toBe(false);
    expect(rolDelNicho('cocina', 'supermercado')).toBe(false);
    expect(rolDelNicho('cajero', 'supermercado')).toBe(true);
    expect(rolDelNicho('supervisor', 'supermercado')).toBe(true);
    expect(rolDelNicho('mesero', 'restaurante')).toBe(true);
    expect(rolDelNicho('supervisor', 'restaurante')).toBe(false);
    expect(rolesAsignablesDe('supermercado')).toEqual([
      'dueno',
      'administrador',
      'supervisor',
      'cajero',
    ]);
    expect(rolesAsignablesDe()).toEqual(['dueno', 'administrador', 'cajero', 'mesero', 'cocina']);
  });

  it('lo que hace cada rol se dice con las palabras del supermercado', () => {
    expect(descripcionDelRol('administrador', 'supermercado')).toContain('Productos');
    expect(descripcionDelRol('administrador')).toContain('Menú');
    // Lo que no cambia se dice igual.
    expect(descripcionDelRol('domiciliario', 'supermercado')).toBe(
      descripcionDelRol('domiciliario'),
    );
  });

  it('las pantallas de un cajero de supermercado: sin mesas, y el mostrador es "Vender"', () => {
    expect(pantallasDeRol('cajero', 'supermercado').map((p) => p.etiqueta)).toEqual([
      'Caja',
      'Vender',
      'Clientes',
    ]);
    expect(pantallasDeRol('cajero').map((p) => p.etiqueta)).toContain('Mesas');
  });
});

describe('navegación por tipo de negocio', () => {
  it('un supermercado no ve mesas, pedidos de mesero, avisos ni la cocina', () => {
    const delCajero = idsDeSecciones('cajero', 'supermercado');
    expect(delCajero).toEqual(['caja', 'mostrador', 'clientes', 'perfil']);
    const delDueno = idsDeSecciones('dueno', 'supermercado');
    expect(delDueno).not.toContain('mesas');
    expect(delDueno).not.toContain('mesasAdmin');
    expect(delDueno).toContain('menu');
    for (const id of ['mesas', 'pedidos', 'avisos', 'mesasAdmin', 'cocina']) {
      const seccion = SECCIONES.find((s) => s.id === id);
      expect(seccion && esSeccionDelNicho(seccion, 'supermercado')).toBe(false);
      expect(seccion && esSeccionDelNicho(seccion, 'restaurante')).toBe(true);
    }
  });

  it('en un supermercado, el menú se llama Productos y el mostrador, Vender', () => {
    const secciones = seccionesDe('dueno', undefined, 'supermercado');
    expect(secciones.find((s) => s.id === 'menu')?.etiqueta).toBe('Productos');
    expect(secciones.find((s) => s.id === 'mostrador')?.etiqueta).toBe('Vender');
    // En un restaurante, como siempre (y sin tipo, también).
    expect(seccionesDe('dueno').find((s) => s.id === 'menu')?.etiqueta).toBe('Menú');
    // La lista original no cambia.
    expect(SECCIONES.find((s) => s.id === 'menu')?.etiqueta).toBe('Menú');
  });

  it('entrar a las mesas o a la cocina de un supermercado lleva al inicio', () => {
    const base = { rol: /** @type {const} */ ('cajero'), tipo: 'supermercado' };
    expect(redireccionNecesaria({ ...base, ruta: '/mesas', seccion: 'mesas' })).toBe('/caja');
    expect(redireccionNecesaria({ ...base, ruta: '/cocina', seccion: 'cocina' })).toBe('/caja');
    expect(
      redireccionNecesaria({ ...base, rol: 'dueno', ruta: '/admin/mesas', seccion: 'mesasAdmin' }),
    ).toBe(inicioDe('dueno'));
    expect(redireccionNecesaria({ ...base, ruta: '/mostrador', seccion: 'mostrador' })).toBeNull();
    // En un restaurante, entra.
    expect(redireccionNecesaria({ rol: 'cajero', ruta: '/mesas', seccion: 'mesas' })).toBeNull();
  });
});

describe('módulos y planes por tipo de negocio', () => {
  it('un supermercado no tiene domicilios (por ahora) ni avisos al mesero; los dos, promociones', () => {
    expect(modulosDelNicho('supermercado')).toEqual([
      'inventario',
      'clientes',
      'reportes',
      'auditoria',
      'historial_caja',
      'promociones',
      'reportes_excel',
    ]);
    expect(modulosDelNicho()).toContain('domicilios');
    // Las promociones y el informe en Excel son de los dos (cada uno con su cálculo y su libro).
    expect(modulosDelNicho()).toContain('promociones');
    expect(modulosDelNicho()).toContain('reportes_excel');
    expect(esModuloDelNicho('domicilios', 'supermercado')).toBe(false);
    expect(esModuloDelNicho('domicilios', 'restaurante')).toBe(true);
    expect(esModuloDelNicho('promociones', 'restaurante')).toBe(true);
  });

  it('los planes de cada tipo; uno sin tipo es de restaurante', () => {
    const planes = [
      { clave: 'pro', tipoNegocio: 'restaurante' },
      { clave: 'viejo' },
      { clave: 'super', tipoNegocio: 'supermercado' },
    ];
    expect(planesDelNicho(planes, 'supermercado').map((p) => p.clave)).toEqual(['super']);
    expect(planesDelNicho(planes, 'restaurante').map((p) => p.clave)).toEqual(['pro', 'viejo']);
  });

  it('el WhatsApp a Zenda nombra la marca del negocio', () => {
    const enlace = enlaceWhatsAppZenda(
      { nombre: 'El Ahorro', nit: '900777888', tipoNegocio: 'supermercado' },
      'renovar',
    );
    expect(decodeURIComponent(enlace)).toContain('renovar mi plan de SuperZenda');
    expect(decodeURIComponent(enlaceWhatsAppZenda({ nit: '900111222' }, 'elegir'))).toContain(
      'mi plan de Zenda.',
    );
  });
});

describe('negocios de la consola por tipo', () => {
  const suscripcion = /** @type {any} */ ({ estado: 'prueba' });
  const negocios = /** @type {any[]} */ ([
    { id: '1', nombre: 'La Industria', nit: '900111222', ciudad: 'Cali', suscripcion },
    {
      id: '2',
      nombre: 'El Ahorro',
      nit: '900777888',
      ciudad: 'Medellín',
      tipoNegocio: 'supermercado',
      suscripcion,
    },
  ]);

  it('filtra por tipo, también junto con la búsqueda', () => {
    expect(negociosDelNicho(negocios, 'supermercado').map((n) => n.id)).toEqual(['2']);
    expect(negociosDelNicho(negocios, 'restaurante').map((n) => n.id)).toEqual(['1']);
    expect(negociosDelNicho(negocios, null)).toHaveLength(2);
    expect(filtrarNegocios(negocios, { tipo: 'restaurante', busqueda: 'ahorro' })).toEqual([]);
    expect(filtrarNegocios(negocios, { tipo: 'supermercado', busqueda: 'ahorro' })).toHaveLength(1);
  });
});
