// @ts-check
// Los negocios en la consola de Zenda: la lista de todos con su plan y su estado, la ficha de
// uno, crear un negocio con su dueño, registrar sus pagos y armar su plan personalizado.
//
// La consola ve quién es cada negocio y su plan; no ve su operación (pedidos, ventas, clientes)
// ni su configuración. La tabla tenants es de Zenda (sin RLS) y se lee directo; lo que está
// dentro de un negocio (sus usuarios, su auditoría) se lee con conNegocio, como en la app: RLS
// sigue aislando cada negocio. Los pagos y el plan usan las mismas funciones que el
// administrador de Zenda del negocio, con la cuenta de Zenda como autora en la auditoría.
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { hashearContrasena } from '../../lib/contrasenas.js';
import { prisma } from '../../lib/db.js';
import { NICHOS, PLAN_INICIAL, REGIMEN_INICIAL } from '../../config/nichos.js';
import { AppError } from '../../lib/errors.js';
import { conNegocio } from '../../lib/negocio.js';
import { presentarNegocio } from '../negocios/negocios.service.js';
import { exigirPlanDelNicho, exigirRegimenDelNicho } from '../negocios/nichoDelNegocio.js';
import { CAMPOS_SUSCRIPCION } from '../negocios/suscripcion.js';
import { ajustarSuscripcion, registrarPagoSuscripcion } from '../negocios/suscripcion.service.js';
import { NOMBRE_PRIMERA_CAJA } from '../cajas/cajas.schemas.js';
import { ROLES_CON_LIMITE } from '../usuarios/limiteDeUsuarios.js';

/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('../negocios/suscripcion.js').EstadoSuscripcion} EstadoSuscripcion */
/** @typedef {import('../../config/nichos.js').TipoNegocio} TipoNegocio */

/** Lo que la consola lee de cada negocio: quién es y su suscripción. */
const CAMPOS_NEGOCIO = /** @type {const} */ ({
  id: true,
  nombre: true,
  nit: true,
  ciudad: true,
  regimenImpuesto: true,
  creadoEn: true,
  ...CAMPOS_SUSCRIPCION,
});

/** Acciones de la auditoría que cuentan la historia del plan del negocio. */
const ACCIONES_DEL_PLAN = [
  ACCIONES.CREAR_NEGOCIO,
  ACCIONES.REGISTRAR_PAGO_SUSCRIPCION,
  ACCIONES.CAMBIAR_SUSCRIPCION,
];

/** Cuántos movimientos del plan trae la ficha (los más recientes). */
const MAXIMO_MOVIMIENTOS = 50;

/**
 * Todos los negocios con su tipo, su plan, su estado, sus módulos y cuántos usuarios usa de su
 * límite. Van primero los que vencen antes: así se ve a quién cobrarle.
 * @param {{ buscar?: string, estado?: EstadoSuscripcion, tipo?: TipoNegocio }} filtros
 */
export async function listarNegocios({ buscar, estado, tipo }) {
  const registros = await prisma.tenant.findMany({
    where: {
      ...(tipo ? { tipoNegocio: tipo } : {}),
      ...(buscar
        ? {
            OR: [
              { nombre: { contains: buscar, mode: 'insensitive' } },
              { nit: { startsWith: buscar } },
            ],
          }
        : {}),
    },
    select: CAMPOS_NEGOCIO,
    orderBy: [{ venceEl: 'asc' }, { nombre: 'asc' }],
  });

  // El estado se calcula con la fecha de hoy, así que se filtra después de presentarlos.
  const presentados = registros
    .map((registro) => presentarNegocio(registro))
    .filter((negocio) => !estado || negocio.suscripcion.estado === estado);

  // Los usuarios se cuentan dentro de cada negocio (RLS): una transacción corta por negocio,
  // una después de otra para no ocupar todas las conexiones. Para decenas de negocios es rápido;
  // con cientos convendría guardar el conteo.
  const negocios = [];
  for (const negocio of presentados) {
    const usados = await conNegocio(negocio.id, (tx) => usuariosQueCuentan(tx));
    negocios.push({ ...negocio, usuarios: { usados, limite: negocio.maxUsuarios } });
  }
  return { negocios };
}

/**
 * La ficha de un negocio: su plan y su estado, cuántos usuarios usa, sus dueños (para
 * contactarlos) y la historia de su plan (creación, pagos y cambios), de lo más reciente a lo
 * más antiguo.
 * @param {string} tenantId
 * @throws {AppError} 404 si el negocio no existe.
 */
export async function fichaDelNegocio(tenantId) {
  const registro = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: CAMPOS_NEGOCIO,
  });
  if (!registro) throw errorNegocioNoExiste();

  const adentro = await conNegocio(tenantId, async (tx) => ({
    usados: await usuariosQueCuentan(tx),
    duenos: await tx.usuario.findMany({
      where: { rol: 'dueno', activo: true },
      select: { nombre: true, email: true },
      orderBy: { nombre: 'asc' },
    }),
    movimientos: await tx.auditoria.findMany({
      where: { accion: { in: ACCIONES_DEL_PLAN } },
      orderBy: { fecha: 'desc' },
      take: MAXIMO_MOVIMIENTOS,
      select: {
        fecha: true,
        accion: true,
        detalle: true,
        usuario: { select: { nombre: true } },
        cuentaZenda: { select: { nombre: true } },
      },
    }),
  }));

  const negocio = presentarNegocio(registro);
  return {
    ...negocio,
    usuarios: { usados: adentro.usados, limite: negocio.maxUsuarios },
    duenos: adentro.duenos,
    historialDelPlan: adentro.movimientos.map(
      ({ fecha, accion, detalle, usuario, cuentaZenda }) => ({
        fecha,
        accion,
        // Quién lo hizo: una cuenta de Zenda desde la consola, o alguien con cuenta en el negocio
        // (su administrador de Zenda).
        autor: cuentaZenda
          ? { nombre: cuentaZenda.nombre, desdeLaConsola: true }
          : { nombre: usuario?.nombre ?? null, desdeLaConsola: false },
        detalle,
      }),
    ),
  };
}

/**
 * Crea un negocio con la cuenta de su dueño. Es de un tipo (restaurante o supermercado) que no
 * cambia después, y empieza con el mes de prueba del plan elegido o del plan inicial de su tipo.
 * No depende de REGISTRO_HABILITADO: es Zenda quien lo crea.
 * @param {string} cuentaZendaId Quién lo crea.
 * @param {{
 *   negocio: { nombre: string, nit: string, ciudad?: string,
 *     regimenImpuesto?: 'responsable_inc' | 'franquicia_iva' | 'no_responsable' },
 *   tipoNegocio: TipoNegocio,
 *   dueno: { nombre: string, email: string, contrasena: string },
 *   plan?: string,
 * }} datos
 * @throws {AppError} 422 si el plan no existe, está archivado o es de otro tipo de negocio, o si
 *   el régimen de impuestos no se usa en ese tipo; 409 si el NIT ya está registrado.
 */
export async function crearNegocio(cuentaZendaId, { negocio, tipoNegocio, dueno, plan }) {
  // 1. El plan tiene que existir, ofrecerse y ser del tipo del negocio.
  const clavePlan = plan ?? PLAN_INICIAL[tipoNegocio];
  const delCatalogo = await prisma.plan.findUnique({
    where: { clave: clavePlan },
    select: { nombre: true, archivado: true, tipoNegocio: true },
  });
  if (!delCatalogo || delCatalogo.archivado) {
    throw new AppError(422, 'PLAN_NO_EXISTE', 'Ese plan no existe o ya no se ofrece');
  }
  exigirPlanDelNicho(delCatalogo, tipoNegocio);

  // 2. El régimen de impuestos también debe existir en su tipo (un supermercado no cobra INC).
  const regimenImpuesto = negocio.regimenImpuesto ?? REGIMEN_INICIAL[tipoNegocio];
  exigirRegimenDelNicho(regimenImpuesto, tipoNegocio);

  // 3. El hash va fuera de la transacción (argon2 es lento a propósito) y el id se genera aquí
  //    porque hay que fijar el negocio activo antes de crearlo (RLS).
  const passwordHash = await hashearContrasena(dueno.contrasena);
  const tenantId = randomUUID();

  // 4. El negocio, su dueño y el registro en su auditoría (y en el historial de la consola),
  //    todo o nada.
  try {
    await conNegocio(tenantId, async (tx) => {
      await tx.tenant.create({
        data: {
          id: tenantId,
          ...negocio,
          regimenImpuesto,
          tipoNegocio,
          plan: clavePlan,
          // En un supermercado no hay propina.
          ...(tipoNegocio === 'supermercado' ? { propinaSugerida: 0 } : {}),
        },
      });
      const usuario = await tx.usuario.create({
        data: {
          tenantId,
          nombre: dueno.nombre,
          email: dueno.email,
          passwordHash,
          rol: 'dueno',
        },
      });
      // Un supermercado empieza con su primera caja: así puede vender desde el primer día.
      if (tipoNegocio === 'supermercado') {
        await tx.caja.create({ data: { tenantId, nombre: NOMBRE_PRIMERA_CAJA } });
      }
      await registrarAuditoria(
        tx,
        { tenantId, cuentaZendaId },
        {
          accion: ACCIONES.CREAR_NEGOCIO,
          entidad: 'tenants',
          entidadId: tenantId,
          detalle: {
            nombre: negocio.nombre,
            nit: negocio.nit,
            tipo: NICHOS[tipoNegocio].marca,
            plan: clavePlan,
            dueno: { id: usuario.id, nombre: dueno.nombre, email: dueno.email },
          },
        },
      );
    });
  } catch (error) {
    // El NIT es único en todo el sistema.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'NIT_YA_REGISTRADO', 'Ya existe un negocio registrado con ese NIT');
    }
    throw error;
  }

  return fichaDelNegocio(tenantId);
}

/**
 * Registra un pago del negocio (ver registrarPagoSuscripcion).
 * @param {string} cuentaZendaId
 * @param {string} tenantId
 * @param {{ plan: string, cicloPago: 'mensual' | 'anual', nota?: string }} pago
 * @throws {AppError} 404 si el negocio no existe; 422 si el plan no existe o está archivado.
 */
export async function registrarPagoDelNegocio(cuentaZendaId, tenantId, pago) {
  await exigirQueExista(tenantId);
  return registrarPagoSuscripcion({ tenantId, cuentaZendaId }, pago);
}

/**
 * Corrige la suscripción del negocio o arma su plan personalizado (ver ajustarSuscripcion).
 * @param {string} cuentaZendaId
 * @param {string} tenantId
 * @param {Parameters<typeof ajustarSuscripcion>[1]} cambios
 * @throws {AppError} 404 si el negocio no existe; 422 si el plan no sirve o falta el ciclo.
 */
export async function ajustarPlanDelNegocio(cuentaZendaId, tenantId, cambios) {
  await exigirQueExista(tenantId);
  return ajustarSuscripcion({ tenantId, cuentaZendaId }, cambios);
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * Usuarios del negocio que cuentan para su límite. RLS deja contar solo los de ese negocio.
 * @param {TransaccionPrisma} tx Transacción abierta con conNegocio.
 */
function usuariosQueCuentan(tx) {
  return tx.usuario.count({ where: { activo: true, rol: { in: [...ROLES_CON_LIMITE] } } });
}

/**
 * @param {string} tenantId
 * @throws {AppError} 404 si el negocio no existe.
 */
async function exigirQueExista(tenantId) {
  const negocio = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
  if (!negocio) throw errorNegocioNoExiste();
}

function errorNegocioNoExiste() {
  return new AppError(404, 'NEGOCIO_NO_EXISTE', 'No existe un negocio con ese id');
}
