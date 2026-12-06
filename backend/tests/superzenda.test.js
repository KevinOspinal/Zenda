// @ts-check
// Pruebas de SuperZenda, el tipo de negocio de los supermercados (ver src/config/nichos.js):
// - Un supermercado no tiene mesas, cocina, opciones de los platos, meseros ni propina; un
//   restaurante sigue igual.
// - Lo vendido sale con el cliente al cobrar: no queda nada pendiente para una cocina.
// - Sus planes y sus módulos son los de su tipo: en la app, en la consola y al cambiar de plan.
// - La app recibe el tipo del negocio para su marca y sus pantallas.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import { crearCuentaZendaDePrueba, crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** @type {import('./ayudantes.js').NegocioDePrueba} */
let supermercado;
/** @type {import('./ayudantes.js').NegocioDePrueba} */
let restaurante;
/** @type {Awaited<ReturnType<typeof crearCuentaZendaDePrueba>>} */
let kevin;
/** Arroz de $2.900 del supermercado. */
let arroz = '';

/**
 * @param {'get' | 'post' | 'patch' | 'put' | 'delete'} metodo
 * @param {string} ruta
 * @param {string} encabezado
 * @param {Record<string, unknown>} [cuerpo]
 */
function llamar(metodo, ruta, encabezado, cuerpo) {
  const peticion = request(app)[metodo](ruta).set('Authorization', encabezado);
  return cuerpo ? peticion.send(cuerpo) : peticion;
}

/**
 * Petición a la consola de Zenda.
 * @param {'get' | 'post' | 'patch'} metodo
 * @param {string} ruta
 * @param {Record<string, unknown>} [cuerpo]
 */
const consola = (metodo, ruta, cuerpo) => llamar(metodo, ruta, kevin.encabezado, cuerpo);

beforeAll(async () => {
  kevin = await crearCuentaZendaDePrueba('superzenda@zenda.test');
  supermercado = await crearNegocioDePrueba('615000001', {
    tipoNegocio: 'supermercado',
    regimenImpuesto: 'no_responsable',
  });
  restaurante = await crearNegocioDePrueba('615000002');

  arroz = await conNegocio(supermercado.tenantId, async (tx) => {
    const categoria = await tx.categoria.create({
      data: { tenantId: supermercado.tenantId, nombre: 'Granos' },
    });
    const producto = await tx.producto.create({
      data: {
        tenantId: supermercado.tenantId,
        categoriaId: categoria.id,
        nombre: 'Arroz blanco 500 g',
        precio: '2900',
        tipoImpuesto: 'exento',
      },
    });
    return producto.id;
  });
  await llamar('post', '/caja/abrir', supermercado.encabezados.cajero, {
    montoInicial: 100000,
    cajaId: supermercado.cajaId,
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('lo que es solo de los restaurantes', () => {
  it('un supermercado no tiene mesas ni opciones de los platos; un restaurante sí', async () => {
    const mesas = await llamar('get', '/mesas', supermercado.encabezados.dueno);
    const opciones = await llamar('get', '/grupos-opciones', supermercado.encabezados.dueno);

    expect(mesas.status).toBe(403);
    expect(mesas.body.error).toEqual({
      code: 'NO_DISPONIBLE_EN_ESTE_NEGOCIO',
      message: 'Esta función no está disponible en SuperZenda',
    });
    expect(opciones.status).toBe(403);
    expect((await llamar('get', '/mesas', restaurante.encabezados.dueno)).status).toBe(200);
    expect((await llamar('get', '/grupos-opciones', restaurante.encabezados.dueno)).status).toBe(
      200,
    );
  });

  it('no se envía a cocina ni se divide la cuenta, pero sí se toma el pedido', async () => {
    const pedido = await llamar('post', '/pedidos', supermercado.encabezados.cajero, {
      items: [{ productoId: arroz, cantidad: 2 }],
    });
    expect(pedido.status).toBe(201);

    const cocina = await llamar(
      'post',
      `/pedidos/${pedido.body.id}/enviar-cocina`,
      supermercado.encabezados.cajero,
    );
    const dividir = await llamar(
      'post',
      `/pedidos/${pedido.body.id}/dividir`,
      supermercado.encabezados.cajero,
      { items: [{ itemId: pedido.body.items[0].id, cantidad: 1 }] },
    );

    expect(cocina.status).toBe(403);
    expect(dividir.status).toBe(403);
    expect(dividir.body.error.code).toBe('NO_DISPONIBLE_EN_ESTE_NEGOCIO');
  });

  it('no tiene meseros ni cocina entre sus roles', async () => {
    const mesero = await llamar('post', '/usuarios', supermercado.encabezados.administrador_zenda, {
      nombre: 'Mesero',
      email: 'mesero@615000001.test',
      contrasena: 'Mesero-2026',
      rol: 'mesero',
    });
    const cajero = await llamar('post', '/usuarios', supermercado.encabezados.administrador_zenda, {
      nombre: 'Caja 3',
      email: 'caja3@615000001.test',
      contrasena: 'Cajero-2026',
      rol: 'cajero',
    });
    const aCocina = await llamar(
      'patch',
      `/usuarios/${cajero.body.id}`,
      supermercado.encabezados.administrador_zenda,
      { rol: 'cocina' },
    );

    expect(mesero.status).toBe(422);
    expect(mesero.body.error).toEqual({
      code: 'ROL_NO_DISPONIBLE',
      message: 'El rol mesero no existe en SuperZenda',
    });
    expect(cajero.status).toBe(201);
    expect(aCocina.status).toBe(422);
  });

  it('no sugiere propina', async () => {
    const conPropina = await llamar('patch', '/negocios/actual', supermercado.encabezados.dueno, {
      propinaSugerida: '10',
    });
    const sinPropina = await llamar('patch', '/negocios/actual', supermercado.encabezados.dueno, {
      propinaSugerida: '0',
    });

    expect(conPropina.status).toBe(422);
    expect(conPropina.body.error.code).toBe('PROPINA_NO_APLICA');
    expect(sinPropina.status).toBe(200);
  });
});

describe('cobro en un supermercado', () => {
  it('no recibe propina', async () => {
    const pedido = await llamar('post', '/pedidos', supermercado.encabezados.cajero, {
      items: [{ productoId: arroz, cantidad: 1 }],
    });

    const cobro = await llamar(
      'post',
      `/pedidos/${pedido.body.id}/cobrar`,
      supermercado.encabezados.cajero,
      { pagos: [{ metodo: 'efectivo', monto: '3900' }], propina: '1000' },
    );

    expect(cobro.status).toBe(422);
    expect(cobro.body.error.code).toBe('PROPINA_NO_APLICA');
  });

  it('lo vendido sale con el cliente: queda entregado al pagar, con su recibo', async () => {
    const pedido = await llamar('post', '/pedidos', supermercado.encabezados.cajero, {
      items: [{ productoId: arroz, cantidad: 3 }],
    });

    const cobro = await llamar(
      'post',
      `/pedidos/${pedido.body.id}/cobrar`,
      supermercado.encabezados.cajero,
      { pagos: [{ metodo: 'efectivo', monto: '8700', recibido: '10000' }] },
    );

    expect(cobro.status).toBe(200);
    expect(cobro.body.cambio).toBe('1300.00');
    expect(cobro.body.pedido.estado).toBe('pagado');
    expect(cobro.body.pedido.propinaSugerida).toBe('0.00');
    expect(cobro.body.pedido.items.map((/** @type {any} */ item) => item.estadoCocina)).toEqual([
      'entregado',
    ]);
    expect(cobro.body.pedido.recibo.numero).toBeGreaterThan(0);
  });
});

describe('la app sabe de qué tipo es el negocio', () => {
  it('lo trae el perfil y los datos del negocio', async () => {
    const perfil = await llamar('get', '/auth/yo', supermercado.encabezados.cajero);
    const actual = await llamar('get', '/negocios/actual', supermercado.encabezados.dueno);
    const delRestaurante = await llamar('get', '/auth/yo', restaurante.encabezados.cajero);

    expect(perfil.body.negocio.tipoNegocio).toBe('supermercado');
    expect(actual.body.tipoNegocio).toBe('supermercado');
    expect(delRestaurante.body.negocio.tipoNegocio).toBe('restaurante');
  });

  it('el catálogo trae solo los planes y los módulos de su tipo', async () => {
    const delSuper = await llamar('get', '/planes', supermercado.encabezados.dueno);
    const delRestaurante = await llamar('get', '/planes', restaurante.encabezados.dueno);

    const claves = (/** @type {{ clave: string }[]} */ lista) => lista.map(({ clave }) => clave);
    expect(claves(delSuper.body.planes)).toEqual(['super_esencial', 'super', 'super_pro']);
    expect(claves(delSuper.body.modulos)).toEqual([
      'inventario',
      'clientes',
      'reportes',
      'auditoria',
      'historial_caja',
      'promociones',
      'reportes_excel',
    ]);
    expect(claves(delRestaurante.body.planes)).toEqual(['esencial', 'restaurante', 'pro']);
    expect(claves(delRestaurante.body.modulos)).toContain('avisos_mesero');
    // Las promociones y el Excel son de los dos tipos de negocio.
    expect(claves(delRestaurante.body.modulos)).toContain('promociones');
  });
});

describe('planes y módulos de su tipo en la consola', () => {
  const nuevo = {
    negocio: { nombre: 'Mercado La Canasta', nit: '615000009', ciudad: 'Cali' },
    tipoNegocio: 'supermercado',
    dueno: { nombre: 'Rosa Pérez', email: 'rosa@lacanasta.test', contrasena: 'Canasta-2026' },
  };

  it('un supermercado nuevo prueba el plan Super y no sugiere propina', async () => {
    const res = await consola('post', '/plataforma/negocios', nuevo);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      nombre: 'Mercado La Canasta',
      tipoNegocio: 'supermercado',
      suscripcion: { plan: 'super', enPrueba: true },
    });
    const guardado = await prisma.tenant.findUniqueOrThrow({ where: { nit: '615000009' } });
    expect(guardado.propinaSugerida.toFixed(0)).toBe('0');
    // Sin régimen, empieza como no responsable (un supermercado no cobra impoconsumo).
    expect(guardado.regimenImpuesto).toBe('no_responsable');
    // Empieza con su primera caja, para vender desde el primer día.
    const cajas = await conNegocio(guardado.id, (tx) => tx.caja.findMany());
    expect(cajas.map((caja) => caja.nombre)).toEqual(['Caja 1']);
  });

  it('un supermercado no puede tener el régimen de impoconsumo (INC)', async () => {
    const res = await consola('post', '/plataforma/negocios', {
      ...nuevo,
      negocio: { ...nuevo.negocio, nit: '615000011', regimenImpuesto: 'responsable_inc' },
    });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('REGIMEN_DE_OTRO_TIPO');
    expect(await prisma.tenant.findUnique({ where: { nit: '615000011' } })).toBeNull();

    // Tampoco se le cambia después desde la configuración; a IVA sí.
    const aInc = await llamar(
      'patch',
      '/negocios/actual',
      supermercado.encabezados.administrador_zenda,
      {
        regimenImpuesto: 'responsable_inc',
      },
    );
    expect(aInc.status).toBe(422);
    expect(aInc.body.error.message).toBe(
      'El impuesto al consumo (INC) es de los restaurantes: no se usa en SuperZenda',
    );
    const aIva = await llamar(
      'patch',
      '/negocios/actual',
      supermercado.encabezados.administrador_zenda,
      {
        regimenImpuesto: 'franquicia_iva',
      },
    );
    expect(aIva.status).toBe(200);
    await llamar('patch', '/negocios/actual', supermercado.encabezados.administrador_zenda, {
      regimenImpuesto: 'no_responsable',
    });
  });

  it('no se crea un supermercado con un plan de restaurante', async () => {
    const res = await consola('post', '/plataforma/negocios', {
      ...nuevo,
      negocio: { ...nuevo.negocio, nit: '615000010' },
      plan: 'pro',
    });

    expect(res.status).toBe(422);
    expect(res.body.error).toEqual({
      code: 'PLAN_DE_OTRO_TIPO',
      message: 'El plan Pro es de Zenda y este negocio usa SuperZenda',
    });
    expect(await prisma.tenant.findUnique({ where: { nit: '615000010' } })).toBeNull();
  });

  it('no se le pasa a un plan ni se le encienden módulos de otro tipo', async () => {
    const ruta = `/plataforma/negocios/${supermercado.tenantId}/suscripcion`;

    const otroPlan = await consola('patch', ruta, { plan: 'restaurante' });
    const pago = await consola('post', `/plataforma/negocios/${supermercado.tenantId}/pagos`, {
      plan: 'pro',
      cicloPago: 'mensual',
    });
    const domicilios = await consola('patch', ruta, { modulos: ['inventario', 'domicilios'] });
    const suPlan = await consola('patch', ruta, { plan: 'super' });

    expect(otroPlan.status).toBe(422);
    expect(otroPlan.body.error.code).toBe('PLAN_DE_OTRO_TIPO');
    expect(pago.status).toBe(422);
    expect(domicilios.status).toBe(422);
    expect(domicilios.body.error).toEqual({
      code: 'MODULO_DE_OTRO_TIPO',
      message: 'Domicilios: no se puede usar en SuperZenda',
    });
    expect(suPlan.status).toBe(200);
    expect(suPlan.body.suscripcion.plan).toBe('super');
  });

  it('los planes llevan su tipo, y sus módulos tienen que ser de ese tipo', async () => {
    const lista = await consola('get', '/plataforma/planes');
    const conAvisos = await consola('post', '/plataforma/planes', {
      clave: 'super_avisos_615',
      nombre: 'Super con avisos',
      tipoNegocio: 'supermercado',
      precioMensual: '100000',
      precioAnual: '1000000',
      maxUsuarios: 5,
      maxCajas: 2,
      modulos: ['avisos_mesero'],
    });
    const editar = await consola('patch', '/plataforma/planes/super_esencial', {
      modulos: ['domicilios'],
    });
    const archivar = await consola('patch', '/plataforma/planes/super', { archivado: true });

    const tipos = Object.fromEntries(
      lista.body.planes.map((/** @type {any} */ plan) => [plan.clave, plan.tipoNegocio]),
    );
    expect(tipos).toMatchObject({ pro: 'restaurante', super: 'supermercado' });
    expect(conAvisos.status).toBe(422);
    expect(conAvisos.body.error.code).toBe('MODULO_DE_OTRO_TIPO');
    expect(editar.status).toBe(422);
    // Super es el plan de los supermercados nuevos: no se archiva.
    expect(archivar.status).toBe(422);
    expect(archivar.body.error.code).toBe('PLAN_POR_DEFECTO');
  });

  it('la lista de negocios se filtra por tipo', async () => {
    const supermercados = await consola(
      'get',
      '/plataforma/negocios?buscar=6150000&tipo=supermercado',
    );
    const restaurantes = await consola(
      'get',
      '/plataforma/negocios?buscar=6150000&tipo=restaurante',
    );

    const nits = (/** @type {any} */ res) => res.body.negocios.map((/** @type {any} */ n) => n.nit);
    expect(nits(supermercados).sort()).toEqual(['615000001', '615000009']);
    expect(nits(restaurantes)).toEqual(['615000002']);
  });
});
