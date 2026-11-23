// @ts-check
// Pruebas de los bloqueos del plan de cada negocio:
// - Un módulo apagado bloquea sus rutas (403 MODULO_NO_INCLUIDO), también al administrador de
//   Zenda; lo que viene en todos los planes sigue, y al encenderlo vuelve de inmediato.
// - Al apagar domicilios, lo que estaba en curso se termina: el domicilio que ya salió se
//   entrega y se liquida, y el reenvío de una venta sin internet no se pierde.
// - Inventario apagado: la venta descuenta el stock, pero sin avisos. Clientes apagado: no se
//   cobra a nombre de un cliente.
// - Límite de usuarios: al crear, reactivar o pasar de cocina a otro rol; la cocina y los
//   domiciliarios no cuentan; dos altas al mismo tiempo no pasan el límite.
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import { crearNegocioDePrueba } from './ayudantes.js';

const app = createApp();

/** @typedef {import('./ayudantes.js').NegocioDePrueba} NegocioDePrueba */

/**
 * @param {'get' | 'post' | 'patch' | 'delete'} metodo
 * @param {string} ruta
 * @param {string} encabezado
 * @param {Record<string, unknown>} [cuerpo]
 */
function llamar(metodo, ruta, encabezado, cuerpo) {
  const peticion = request(app)[metodo](ruta).set('Authorization', encabezado);
  return cuerpo ? peticion.send(cuerpo) : peticion;
}

/**
 * Corrige el plan del negocio como lo hace Zenda (módulos, límite de usuarios, plan...).
 * @param {NegocioDePrueba} negocio
 * @param {Record<string, unknown>} cambios
 */
async function ajustarPlan(negocio, cambios) {
  const res = await llamar(
    'patch',
    '/negocios/actual/suscripcion',
    negocio.encabezados.administrador_zenda,
    cambios,
  );
  expect(res.status).toBe(200);
  return res.body;
}

/**
 * Crea un producto en el menú del negocio.
 * @param {NegocioDePrueba} negocio
 * @param {{ nombre: string, precio: string, controlaStock?: boolean }} datos
 */
function crearProducto(negocio, datos) {
  return conNegocio(negocio.tenantId, async (tx) => {
    const categoria = await tx.categoria.create({
      data: { tenantId: negocio.tenantId, nombre: `Categoría de ${datos.nombre}` },
    });
    const producto = await tx.producto.create({
      data: {
        tenantId: negocio.tenantId,
        categoriaId: categoria.id,
        tipoImpuesto: 'impoconsumo',
        ...datos,
      },
    });
    return producto.id;
  });
}

/** Lo que responde una ruta bloqueada por el plan. */
const bloqueadoPor = (/** @type {string} */ nombre) => ({
  code: 'MODULO_NO_INCLUIDO',
  message: `${nombre} no viene en el plan de este negocio`,
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('un módulo apagado', () => {
  /** @type {NegocioDePrueba} */
  let negocio;

  beforeAll(async () => {
    negocio = await crearNegocioDePrueba('985000001', { plan: 'restaurante' });
    await ajustarPlan(negocio, { modulos: [] });
  });

  it('bloquea sus rutas con 403 MODULO_NO_INCLUIDO', async () => {
    const { encabezados } = negocio;
    /** @type {['get' | 'post', string, string, string][]} */
    const bloqueadas = [
      ['get', '/inventario', encabezados.cajero, 'Inventario'],
      ['post', '/inventario/movimientos', encabezados.dueno, 'Inventario'],
      ['get', '/clientes', encabezados.cajero, 'Clientes'],
      ['post', '/clientes', encabezados.cajero, 'Clientes'],
      ['get', '/reportes/resumen', encabezados.dueno, 'Tablero del dueño'],
      ['get', '/auditoria', encabezados.dueno, 'Auditoría'],
      ['get', '/caja/turnos', encabezados.administrador, 'Historial de turnos de caja'],
      ['post', '/domiciliarios', encabezados.administrador_zenda, 'Domicilios'],
    ];

    for (const [metodo, ruta, encabezado, nombre] of bloqueadas) {
      const res = await llamar(metodo, ruta, encabezado, {});
      expect(res.status, ruta).toBe(403);
      expect(res.body.error, ruta).toEqual(bloqueadoPor(nombre));
    }
  });

  it('el rol se revisa primero: el mesero no tiene permiso, traiga o no el plan el módulo', async () => {
    const res = await llamar('get', '/clientes', negocio.encabezados.mesero);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('SIN_PERMISO');
  });

  it('tampoco deja pasar al administrador de Zenda: ve lo que ve el negocio', async () => {
    const res = await llamar('get', '/inventario', negocio.encabezados.administrador_zenda);

    expect(res.status).toBe(403);
    expect(res.body.error).toEqual(bloqueadoPor('Inventario'));
  });

  it('lo que viene en todos los planes sigue funcionando', async () => {
    const { encabezados } = negocio;
    const abiertas = [
      ['/mesas', encabezados.mesero],
      ['/menu', encabezados.mesero],
      ['/caja/estado', encabezados.mesero],
      ['/usuarios', encabezados.administrador_zenda],
      // Ver los domiciliarios y los domicilios en curso sirve para terminar lo pendiente.
      ['/domiciliarios', encabezados.cajero],
      ['/pedidos?domicilios=true', encabezados.cajero],
    ];

    for (const [ruta, encabezado] of abiertas) {
      expect((await llamar('get', ruta, encabezado)).status, ruta).toBe(200);
    }
  });

  it('la auditoría se sigue registrando aunque no se pueda consultar', async () => {
    const registros = await conNegocio(negocio.tenantId, (tx) =>
      tx.auditoria.count({ where: { accion: 'cambiar_suscripcion' } }),
    );

    expect(registros).toBe(1);
  });

  it('al encenderlo, sus rutas responden de inmediato, sin volver a iniciar sesión', async () => {
    await ajustarPlan(negocio, { modulos: ['inventario', 'auditoria'] });

    expect((await llamar('get', '/inventario', negocio.encabezados.cajero)).status).toBe(200);
    const auditoria = await llamar('get', '/auditoria', negocio.encabezados.dueno);
    expect(auditoria.status).toBe(200);
    // Lo que se registró con el módulo apagado está ahí.
    expect(auditoria.body).toHaveLength(2);
    expect((await llamar('get', '/clientes', negocio.encabezados.cajero)).status).toBe(403);
  });
});

describe('al apagar domicilios', () => {
  /** @type {NegocioDePrueba} */
  let negocio;
  const ids = { hamburguesa: '', domiciliario: '' };

  /**
   * Un domicilio contra entrega de una hamburguesa.
   * @param {Record<string, unknown>} [cambios]
   */
  function registrarDomicilio(cambios = {}) {
    return llamar('post', '/pedidos', negocio.encabezados.cajero, {
      tipo: 'domicilio',
      nombreCliente: 'Juan',
      entrega: {
        telefono: '3109876543',
        direccion: 'Calle 10 # 5-20',
        formaPago: 'contra_entrega',
      },
      items: [{ productoId: ids.hamburguesa, cantidad: 1 }],
      ...cambios,
    });
  }

  beforeAll(async () => {
    negocio = await crearNegocioDePrueba('985000002', { plan: 'restaurante' });
    ids.hamburguesa = await crearProducto(negocio, { nombre: 'Hamburguesa', precio: '12000' });
    const domiciliario = await llamar(
      'post',
      '/domiciliarios',
      negocio.encabezados.administrador_zenda,
      { nombre: 'Pedro Gómez', telefono: '3001234567' },
    );
    ids.domiciliario = domiciliario.body.id;
    await llamar('post', '/caja/abrir', negocio.encabezados.cajero, { montoInicial: 0 });
  });

  it('no se registra uno nuevo, pero el que estaba en curso se entrega y se liquida', async () => {
    const { encabezados } = negocio;
    const uuidOffline = crypto.randomUUID();

    // 1. Con el módulo encendido: un domicilio que la cocina ya tiene listo.
    const { body: enCurso } = await registrarDomicilio({ uuidOffline });
    await llamar('post', `/pedidos/${enCurso.id}/enviar-cocina`, encabezados.cajero);
    await llamar('patch', `/pedidos/${enCurso.id}/cocina`, encabezados.cocina, {
      estadoCocina: 'listo',
    });

    // 2. Zenda apaga domicilios: uno nuevo no se registra.
    await ajustarPlan(negocio, { modulos: ['inventario'] });
    const nuevo = await registrarDomicilio();
    expect(nuevo.status).toBe(403);
    expect(nuevo.body.error).toEqual(bloqueadoPor('Domicilios'));

    // 3. El reenvío del que ya existía (una venta hecha sin internet) lo devuelve.
    const reenvio = await registrarDomicilio({ uuidOffline });
    expect(reenvio.status).toBe(200);
    expect(reenvio.body.id).toBe(enCurso.id);

    // 4. El que estaba en curso sale, se entrega y se liquida.
    const despachado = await llamar(
      'post',
      `/pedidos/${enCurso.id}/despachar`,
      encabezados.cajero,
      {
        domiciliarioId: ids.domiciliario,
      },
    );
    expect(despachado.status).toBe(200);
    const entregado = await llamar('post', `/pedidos/${enCurso.id}/entregar`, encabezados.cajero);
    expect(entregado.status).toBe(200);
    const liquidado = await llamar(
      'post',
      `/domiciliarios/${ids.domiciliario}/liquidar`,
      encabezados.cajero,
      { pedidos: [{ pedidoId: enCurso.id }] },
    );
    expect(liquidado.status).toBe(200);
  });

  it('no se registra otro domiciliario ni se le da acceso, pero sí se le quita', async () => {
    const { administrador_zenda: zenda } = negocio.encabezados;

    const darAcceso = await llamar('post', `/domiciliarios/${ids.domiciliario}/acceso`, zenda, {
      email: 'pedro@985000002.test',
      contrasena: 'Domicilios2026',
    });
    expect(darAcceso.status).toBe(403);
    expect(darAcceso.body.error.code).toBe('MODULO_NO_INCLUIDO');

    const editar = await llamar('patch', `/domiciliarios/${ids.domiciliario}`, zenda, {
      activo: false,
    });
    expect(editar.status).toBe(200);
  });
});

describe('inventario y clientes apagados en el cobro', () => {
  /** @type {NegocioDePrueba} */
  let negocio;
  const ids = { arepa: '', cliente: '' };

  /**
   * Cobra en efectivo un pedido de mostrador de una arepa ($5.000).
   * @param {Record<string, unknown>} [cambios]
   */
  async function venderArepa(cambios = {}) {
    const { body: pedido } = await llamar('post', '/pedidos', negocio.encabezados.cajero, {
      items: [{ productoId: ids.arepa, cantidad: 1 }],
    });
    return llamar('post', `/pedidos/${pedido.id}/cobrar`, negocio.encabezados.cajero, {
      pagos: [{ metodo: 'efectivo', monto: '5000' }],
      ...cambios,
    });
  }

  /** Stock de la arepa, como texto. */
  async function stockDeLaArepa() {
    const producto = await conNegocio(negocio.tenantId, (tx) =>
      tx.producto.findUniqueOrThrow({ where: { id: ids.arepa } }),
    );
    return producto.stock.toString();
  }

  beforeAll(async () => {
    negocio = await crearNegocioDePrueba('985000003', { plan: 'restaurante' });
    // Sin stock: cada venta lo deja en negativo, que es cuando se avisa.
    ids.arepa = await crearProducto(negocio, {
      nombre: 'Arepa',
      precio: '5000',
      controlaStock: true,
    });
    const cliente = await llamar('post', '/clientes', negocio.encabezados.cajero, {
      tipoDocumento: 'cc',
      numeroDocumento: '1020304050',
      nombre: 'Ana Pérez',
    });
    expect(cliente.status).toBe(201);
    ids.cliente = cliente.body.id;
    await llamar('post', '/caja/abrir', negocio.encabezados.cajero, { montoInicial: 0 });
  });

  it('con inventario, la venta que deja el stock en negativo lo avisa', async () => {
    const res = await venderArepa();

    expect(res.status).toBe(200);
    expect(res.body.advertencias).toEqual([
      { productoId: ids.arepa, nombre: 'Arepa', stock: '-1' },
    ]);
  });

  it('sin inventario, la venta descuenta el stock pero no avisa', async () => {
    await ajustarPlan(negocio, { modulos: ['clientes'] });

    const res = await venderArepa();

    expect(res.status).toBe(200);
    expect(res.body.advertencias).toEqual([]);
    expect(await stockDeLaArepa()).toBe('-2');
  });

  it('sin clientes, no se cobra a nombre de un cliente; a consumidor final, sí', async () => {
    await ajustarPlan(negocio, { modulos: [] });

    const aNombreDelCliente = await venderArepa({ clienteId: ids.cliente });
    expect(aNombreDelCliente.status).toBe(403);
    expect(aNombreDelCliente.body.error).toEqual(bloqueadoPor('Clientes'));

    expect((await venderArepa()).status).toBe(200);
  });
});

describe('límite de usuarios del plan', () => {
  /** @type {NegocioDePrueba} */
  let negocio;
  let creados = 0;

  /**
   * Crea un empleado como lo hace Zenda.
   * @param {string} rol
   */
  function crearEmpleado(rol) {
    creados += 1;
    return llamar('post', '/usuarios', negocio.encabezados.administrador_zenda, {
      nombre: `Empleado ${creados}`,
      email: `empleado${creados}@985000004.test`,
      rol,
      contrasena: 'Temporal2026',
    });
  }

  /**
   * @param {string} id
   * @param {Record<string, unknown>} cambios
   */
  function editarEmpleado(id, cambios) {
    return llamar('patch', `/usuarios/${id}`, negocio.encabezados.administrador_zenda, cambios);
  }

  /** @param {import('supertest').Response} res */
  function esperarLimite(res) {
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('LIMITE_DE_USUARIOS');
  }

  beforeAll(async () => {
    // Trae dueño, administrador, cajero y mesero (cuentan: 4), cocina y la cuenta de Zenda.
    negocio = await crearNegocioDePrueba('985000004', { plan: 'restaurante' });
    await ajustarPlan(negocio, { maxUsuarios: 5 });
  });

  it('crea hasta el límite; uno más responde 422 LIMITE_DE_USUARIOS', async () => {
    expect((await crearEmpleado('cajero')).status).toBe(201);

    const res = await crearEmpleado('mesero');
    esperarLimite(res);
    expect(res.body.error.message).toContain('5 usuarios activos');
  });

  it('la cocina y los domiciliarios no cuentan', async () => {
    expect((await crearEmpleado('cocina')).status).toBe(201);

    const domiciliario = await llamar(
      'post',
      '/domiciliarios',
      negocio.encabezados.administrador_zenda,
      { nombre: 'Luis Rojas', telefono: '3007654321' },
    );
    const acceso = await llamar(
      'post',
      `/domiciliarios/${domiciliario.body.id}/acceso`,
      negocio.encabezados.administrador_zenda,
      { email: 'luis@985000004.test', contrasena: 'Domicilios2026' },
    );
    expect(acceso.status).toBe(201);
  });

  it('en el límite, pasar de cocina a mesero no se puede; cambiar entre roles que cuentan, sí', async () => {
    esperarLimite(await editarEmpleado(negocio.usuarios.cocina, { rol: 'mesero' }));
    expect((await editarEmpleado(negocio.usuarios.mesero, { rol: 'cajero' })).status).toBe(200);
  });

  it('desactivar libera un cupo; reactivar lo vuelve a ocupar', async () => {
    expect((await editarEmpleado(negocio.usuarios.mesero, { activo: false })).status).toBe(200);
    expect((await editarEmpleado(negocio.usuarios.cocina, { rol: 'mesero' })).status).toBe(200);

    esperarLimite(await editarEmpleado(negocio.usuarios.mesero, { activo: true }));
  });

  it('si baja de plan y queda por encima del límite, los que tiene siguen; no suma otro', async () => {
    // Esencial permite 3 y el negocio tiene 5 que cuentan.
    await ajustarPlan(negocio, { plan: 'esencial' });

    expect((await llamar('get', '/mesas', negocio.encabezados.cajero)).status).toBe(200);
    esperarLimite(await crearEmpleado('administrador'));
  });

  it('sin límite (Pro), crea los que necesite', async () => {
    await ajustarPlan(negocio, { plan: 'pro' });

    expect((await crearEmpleado('mesero')).status).toBe(201);
    expect((await editarEmpleado(negocio.usuarios.mesero, { activo: true })).status).toBe(200);
  });

  it('dos altas al mismo tiempo con un solo cupo: entra una', async () => {
    const activos = await conNegocio(negocio.tenantId, (tx) =>
      tx.usuario.count({
        where: { activo: true, rol: { in: ['dueno', 'administrador', 'cajero', 'mesero'] } },
      }),
    );
    await ajustarPlan(negocio, { maxUsuarios: activos + 1 });

    const respuestas = await Promise.all([crearEmpleado('cajero'), crearEmpleado('mesero')]);

    expect(respuestas.map((res) => res.status).sort()).toEqual([201, 422]);
  });
});
