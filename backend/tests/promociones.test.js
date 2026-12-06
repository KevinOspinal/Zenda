// @ts-check
// Pruebas de las promociones de SuperZenda: el cálculo de cada tipo (y que gana la que más
// descuenta), crearlas y su estado según las fechas, que la caja las aplique sola al vender
// (también con IVA), los reportes con el descuento, permisos por rol, que no existan sin el
// módulo, y la lista de hoy (/promociones/hoy) de la caja rápida, sin días ni franja. Las de los
// restaurantes están en promocionesRestaurante.test.js.
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { hoyEnColombia } from '../src/lib/fechas.js';
import { conNegocio } from '../src/lib/negocio.js';
import {
  descuentoDeLaPromocion,
  mejorPromocion,
} from '../src/modules/promociones/calculoPromociones.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superAhorro;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let conIva;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let restaurante;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let superEsencial;
/** @type {Record<string, string>} */
let productos = {};

/**
 * @param {'get' | 'post' | 'put' | 'delete'} metodo
 * @param {string} ruta
 * @param {string} encabezado
 * @param {Record<string, unknown>} [cuerpo]
 */
function llamar(metodo, ruta, encabezado, cuerpo) {
  const peticion = request(app)[metodo](ruta).set('Authorization', encabezado);
  return cuerpo ? peticion.send(cuerpo) : peticion;
}

/**
 * Vende y cobra en efectivo en la caja 1 de un negocio.
 * @param {import('./ayudantes.js').NegocioDePrueba} negocio
 * @param {{ productoId: string, cantidad: string }[]} items
 * @param {string} total Lo que la caja mostró.
 */
function vender(negocio, items, total) {
  return llamar('post', '/ventas', negocio.encabezados.cajero, {
    uuidOffline: randomUUID(),
    cajaId: negocio.cajaId,
    items,
    totalEsperado: total,
    pagos: [{ metodo: 'efectivo', monto: total }],
  });
}

/**
 * Crea productos en un negocio y abre su caja 1.
 * @param {import('./ayudantes.js').NegocioDePrueba} negocio
 * @param {{ clave: string, nombre: string, precio: string, unidad?: 'unidad' | 'kilogramo',
 *   tipoImpuesto?: 'iva' | 'exento' }[]} lista
 */
async function prepararNegocio(negocio, lista) {
  await conNegocio(negocio.tenantId, async (tx) => {
    const { id: categoriaId } = await tx.categoria.create({
      data: { tenantId: negocio.tenantId, nombre: 'Mercado' },
    });
    for (const { clave, nombre, precio, unidad = 'unidad', tipoImpuesto = 'exento' } of lista) {
      const producto = await tx.producto.create({
        data: { tenantId: negocio.tenantId, categoriaId, nombre, precio, unidad, tipoImpuesto },
      });
      productos[clave] = producto.id;
    }
  });
  await llamar('post', '/caja/abrir', negocio.encabezados.cajero, {
    montoInicial: 100000,
    cajaId: negocio.cajaId,
  });
}

/**
 * Crea una promoción como el dueño.
 * @param {import('./ayudantes.js').NegocioDePrueba} negocio
 * @param {Record<string, unknown>} datos
 */
const crear = (negocio, datos) => llamar('post', '/promociones', negocio.encabezados.dueno, datos);

/** Un día relativo a hoy, AAAA-MM-DD. */
const dia = (/** @type {number} */ dias) =>
  new Date(Date.parse(`${hoyEnColombia()}T12:00:00Z`) + dias * 86_400_000)
    .toISOString()
    .slice(0, 10);

beforeAll(async () => {
  const comoSuper = { tipoNegocio: /** @type {const} */ ('supermercado') };
  superAhorro = await crearNegocioDePrueba('629000001', {
    ...comoSuper,
    regimenImpuesto: 'no_responsable',
  });
  conIva = await crearNegocioDePrueba('629000002', {
    ...comoSuper,
    regimenImpuesto: 'franquicia_iva',
  });
  restaurante = await crearNegocioDePrueba('629000003');
  superEsencial = await crearNegocioDePrueba('629000004', {
    ...comoSuper,
    regimenImpuesto: 'no_responsable',
    plan: 'super_esencial',
  });
  await prepararNegocio(superAhorro, [
    { clave: 'gaseosa', nombre: 'Gaseosa 1.5 L', precio: '4100' },
    { clave: 'arroz', nombre: 'Arroz 1 kg', precio: '5600' },
    { clave: 'huevo', nombre: 'Huevo AA', precio: '600' },
    { clave: 'queso', nombre: 'Queso campesino', precio: '18000', unidad: 'kilogramo' },
  ]);
  await prepararNegocio(conIva, [
    { clave: 'jabon', nombre: 'Jabón en barra', precio: '3570', tipoImpuesto: 'iva' },
  ]);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('el cálculo de una promoción', () => {
  const unidad = { precio: '4100', unidad: 'unidad' };

  it('lleve N pague M: solo los grupos completos, y no en kilos', () => {
    const tresPorDos = {
      id: 'p',
      productoId: 'g',
      tipo: /** @type {const} */ ('lleve_pague'),
      lleve: 3,
      pague: 2,
    };
    expect(descuentoDeLaPromocion(tresPorDos, { ...unidad, cantidad: '2' }).toString()).toBe('0');
    expect(descuentoDeLaPromocion(tresPorDos, { ...unidad, cantidad: '7' }).toString()).toBe(
      '8200',
    );
    expect(
      descuentoDeLaPromocion(tresPorDos, {
        precio: '18000',
        cantidad: '3',
        unidad: 'kilogramo',
      }).toString(),
    ).toBe('0');
  });

  it('descuento y precio por cantidad se redondean a pesos', () => {
    const veinte = {
      id: 'p',
      productoId: 'g',
      tipo: /** @type {const} */ ('descuento'),
      porcentaje: '15',
    };
    // 3 × 4.100 = 12.300; el 15 % = 1.845.
    expect(descuentoDeLaPromocion(veinte, { ...unidad, cantidad: '3' }).toString()).toBe('1845');
    // 0,333 kg × 18.000 = 5.994; el 15 % = 899,1 → 899.
    expect(
      descuentoDeLaPromocion(veinte, {
        precio: '18000',
        cantidad: '0.333',
        unidad: 'kilogramo',
      }).toString(),
    ).toBe('899');
    const desdeSeis = {
      id: 'p',
      productoId: 'g',
      tipo: /** @type {const} */ ('precio_por_cantidad'),
      cantidadMinima: '6',
      precioPromocion: '3800',
    };
    expect(descuentoDeLaPromocion(desdeSeis, { ...unidad, cantidad: '5' }).toString()).toBe('0');
    expect(descuentoDeLaPromocion(desdeSeis, { ...unidad, cantidad: '6' }).toString()).toBe('1800');
  });

  it('gana la que más descuenta', () => {
    const mejor = mejorPromocion(
      [
        { id: 'a', productoId: 'g', tipo: /** @type {const} */ ('descuento'), porcentaje: '10' },
        {
          id: 'b',
          productoId: 'g',
          tipo: /** @type {const} */ ('lleve_pague'),
          lleve: 3,
          pague: 2,
        },
      ],
      { ...unidad, cantidad: '3' },
    );
    expect(mejor?.promocion.id).toBe('b');
    expect(mejor?.descuento.toString()).toBe('4100');
  });
});

describe('crear promociones', () => {
  it('la gerencia las crea; con fechas quedan programadas o vencidas', async () => {
    const res = await crear(superAhorro, {
      productoId: productos.gaseosa,
      nombre: 'Gaseosa 3×2',
      tipo: 'lleve_pague',
      lleve: 3,
      pague: 2,
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ estado: 'vigente', lleve: 3, porcentaje: null });

    const futura = await crear(superAhorro, {
      productoId: productos.arroz,
      nombre: 'Arroz de diciembre',
      tipo: 'descuento',
      porcentaje: '50',
      desde: dia(3),
    });
    expect(futura.body.estado).toBe('programada');
    const vencida = await crear(superAhorro, {
      productoId: productos.arroz,
      nombre: 'Arroz de ayer',
      tipo: 'descuento',
      porcentaje: '50',
      hasta: dia(-1),
    });
    expect(vencida.body.estado).toBe('vencida');

    const mal = await crear(superAhorro, {
      productoId: productos.gaseosa,
      nombre: 'Al revés',
      tipo: 'lleve_pague',
      lleve: 2,
      pague: 3,
    });
    expect(mal.status).toBe(400);

    const cajero = await llamar('post', '/promociones', superAhorro.encabezados.cajero, {
      productoId: productos.gaseosa,
      nombre: 'X',
      tipo: 'descuento',
      porcentaje: '10',
    });
    expect(cajero.status).toBe(403);
  });

  it('la caja trae solo las de hoy', async () => {
    const res = await llamar('get', '/promociones/hoy', superAhorro.encabezados.cajero);
    expect(res.status).toBe(200);
    expect(res.body.map((/** @type {any} */ p) => p.nombre)).toEqual(['Gaseosa 3×2']);
    // En SuperZenda rigen todo el día, todos los días.
    expect(res.body[0]).toMatchObject({ diasSemana: [], horaDesde: null, horaHasta: null });
  });
});

describe('la caja aplica las promociones', () => {
  it('lleve 3 pague 2: el total ya trae el descuento y la línea lo guarda', async () => {
    // 4 gaseosas: se pagan 3 (12.300); el arroz no tiene promoción de hoy.
    const venta = await vender(
      superAhorro,
      [
        { productoId: productos.gaseosa, cantidad: '4' },
        { productoId: productos.arroz, cantidad: '1' },
      ],
      '17900',
    );
    expect(venta.status).toBe(201);
    expect(Number(venta.body.pedido.total)).toBe(17900);
    const gaseosa = venta.body.pedido.items.find(
      (/** @type {any} */ item) => item.productoId === productos.gaseosa,
    );
    expect(Number(gaseosa.descuento)).toBe(4100);

    // Si la caja no la tuvo en cuenta, el total no coincide.
    const sinPromo = await vender(
      superAhorro,
      [{ productoId: productos.gaseosa, cantidad: '3' }],
      '12300',
    );
    expect(sinPromo.status).toBe(409);
    expect(sinPromo.body.error.code).toBe('TOTAL_CAMBIO');
  });

  it('lo pesado en varias líneas cuenta junto, y una pausada no aplica', async () => {
    const promo = await crear(superAhorro, {
      productoId: productos.queso,
      nombre: 'Queso desde 1 kg',
      tipo: 'precio_por_cantidad',
      cantidadMinima: '1',
      precioPromocion: '16000',
    });
    // 0,6 + 0,5 = 1,1 kg: cada kilo a $ 16.000 → 17.600 en vez de 19.800.
    const venta = await vender(
      superAhorro,
      [
        { productoId: productos.queso, cantidad: '0.6' },
        { productoId: productos.queso, cantidad: '0.5' },
      ],
      '17600',
    );
    expect(venta.status).toBe(201);

    await llamar('put', `/promociones/${promo.body.id}`, superAhorro.encabezados.dueno, {
      productoId: productos.queso,
      nombre: 'Queso desde 1 kg',
      tipo: 'precio_por_cantidad',
      cantidadMinima: '1',
      precioPromocion: '16000',
      activa: false,
    });
    const pausada = await vender(
      superAhorro,
      [{ productoId: productos.queso, cantidad: '1' }],
      '18000',
    );
    expect(pausada.status).toBe(201);
  });

  it('con IVA, el impuesto sale de lo que se paga', async () => {
    await crear(conIva, {
      productoId: productos.jabon,
      nombre: 'Jabón -20 %',
      tipo: 'descuento',
      porcentaje: '20',
    });
    // 2 × 3.570 = 7.140; −1.428 = 5.712 = 4.800 + IVA 912.
    const venta = await vender(conIva, [{ productoId: productos.jabon, cantidad: '2' }], '5712');
    expect(venta.status).toBe(201);
    const { total, subtotal, impuestos } = venta.body.pedido;
    expect([total, subtotal, impuestos].map(Number)).toEqual([5712, 4800, 912]);
  });

  it('los reportes cuentan lo vendido con el descuento', async () => {
    const res = await request(app)
      .get('/reportes/por-producto')
      .query({ desde: hoyEnColombia(), hasta: hoyEnColombia() })
      .set('Authorization', superAhorro.encabezados.dueno);
    expect(res.status).toBe(200);
    const fila = res.body.productos.find((/** @type {any} */ producto) =>
      JSON.stringify(producto).includes('Gaseosa 1.5 L'),
    );
    expect(JSON.stringify(fila)).toContain('12300');
  });
});

describe('dónde existen', () => {
  it('borrar una deja las ventas como estaban', async () => {
    const [promo] = (await llamar('get', '/promociones', superAhorro.encabezados.supervisor)).body;
    const res = await llamar('delete', `/promociones/${promo.id}`, superAhorro.encabezados.dueno);
    expect(res.status).toBe(204);
  });

  // Las de los restaurantes se prueban en promocionesRestaurante.test.js.
  it('no sin el módulo; en un restaurante la lista de hoy es la del menú del mesero', async () => {
    const enRestaurante = await llamar('get', '/promociones/hoy', restaurante.encabezados.mesero);
    expect(enRestaurante.status).toBe(200);
    expect(enRestaurante.body).toEqual([]);
    const sinModulo = await llamar('get', '/promociones', superEsencial.encabezados.dueno);
    expect(sinModulo.body.error.code).toBe('MODULO_NO_INCLUIDO');
  });
});
