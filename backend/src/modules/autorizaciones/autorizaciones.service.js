// @ts-check
// PIN de autorización y autorizaciones de la caja (SuperZenda).
//
// En la caja hay acciones delicadas: quitar un producto ya escaneado o cancelar una venta. Si
// las hace un cajero, las autoriza alguien de más confianza (supervisor, administrador o dueño)
// escribiendo su PIN en esa misma caja. Quién autorizó y qué se quitó queda en la auditoría en
// ese momento: la venta todavía no existe en el servidor (vive en la caja hasta que se cobra).
//
// El PIN se guarda solo como hash (argon2id, como las contraseñas). Tras varios intentos
// fallidos se bloquea unos minutos: así no se puede adivinar probando.
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { hashearContrasena, verificarContrasena } from '../../lib/contrasenas.js';
import { aDecimal, redondearMonto, sumar } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { conNegocio } from '../../lib/negocio.js';
import { AUTORIZAN, MAXIMO_INTENTOS_PIN, MINUTOS_BLOQUEO_PIN } from './autorizaciones.schemas.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('./autorizaciones.schemas.js').ACCIONES_CON_PIN[number]} AccionConPin */

/**
 * Los que salen en la lista de la caja para autorizar con su PIN. El administrador de Zenda no:
 * es del equipo de Zenda, no del supermercado.
 */
const AUTORIZAN_EN_LA_CAJA = /** @type {const} */ (['dueno', 'administrador', 'supervisor']);

/** Acción de la auditoría de cada acción de la caja. */
const ACCION_AUDITADA = Object.freeze({
  quitar_producto: ACCIONES.QUITAR_PRODUCTO_DE_VENTA,
  cancelar_venta: ACCIONES.CANCELAR_VENTA,
});

/**
 * @param {string} rol
 * @returns {rol is typeof AUTORIZAN[number]}
 */
export function puedeAutorizar(rol) {
  return AUTORIZAN.some((autoriza) => autoriza === rol);
}

/**
 * Crea o cambia el PIN propio. Pide la contraseña: quien encuentre la sesión abierta en otro
 * equipo no puede ponerse un PIN para autorizar.
 * @param {DatosSesion} sesion
 * @param {{ contrasena: string, pin: string }} datos
 * @throws {AppError} 401 si la contraseña no es correcta.
 */
export async function guardarPin(sesion, { contrasena, pin }) {
  // 1. Verificar la contraseña.
  const usuario = await conNegocio(sesion.tenantId, (tx) =>
    tx.usuario.findUnique({ where: { id: sesion.usuarioId } }),
  );
  if (!usuario || !usuario.activo) {
    throw new AppError(401, 'NO_AUTENTICADO', 'Debe iniciar sesión');
  }
  if (!(await verificarContrasena(usuario.passwordHash, contrasena))) {
    throw new AppError(401, 'CONTRASENA_INCORRECTA', 'La contraseña no es correcta');
  }

  // 2. Guardar el hash del PIN (fuera de la transacción: argon2 es lento) y desbloquearlo.
  const pinHash = await hashearContrasena(pin);
  await conNegocio(sesion.tenantId, async (tx) => {
    await tx.usuario.update({
      where: { id: sesion.usuarioId },
      data: { pinHash, intentosPin: 0, pinBloqueadoHasta: null },
    });
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.CAMBIAR_PIN,
      entidad: 'usuarios',
      entidadId: sesion.usuarioId,
      detalle: { primeraVez: !usuario.pinHash },
    });
  });
}

/**
 * Quienes pueden autorizar con su PIN en la caja: supervisores, administradores y dueños
 * activos que ya tienen PIN, por nombre.
 * @param {DatosSesion} sesion
 */
export function listarQuienesAutorizan(sesion) {
  return conNegocio(sesion.tenantId, (tx) =>
    tx.usuario.findMany({
      where: { activo: true, rol: { in: [...AUTORIZAN_EN_LA_CAJA] }, pinHash: { not: null } },
      select: { id: true, nombre: true, rol: true },
      orderBy: { nombre: 'asc' },
    }),
  );
}

/**
 * Autoriza una acción de la caja y la deja en la auditoría.
 *
 * Si quien está en la caja puede autorizar, la autoriza él mismo. Si es un cajero, autoriza la
 * persona elegida con su PIN.
 *
 * @param {DatosSesion} sesion
 * @param {{ accion: AccionConPin, supervisorId?: string, pin?: string,
 *   productos: { productoId: string, cantidad: string }[] }} datos
 * @returns {Promise<{ autorizadoPor: { id: string, nombre: string } }>}
 * @throws {AppError} 422 PIN_REQUERIDO, PIN_INCORRECTO; 404 AUTORIZADOR_NO_ENCONTRADO,
 *   PRODUCTO_NO_ENCONTRADO; 423 PIN_BLOQUEADO.
 */
export async function autorizar(sesion, { accion, supervisorId, pin, productos }) {
  // Los errores se devuelven en vez de lanzarse dentro de la transacción: así se guarda el
  // intento fallido del PIN (lanzar dentro desharía ese cambio).
  const resultado = await conNegocio(sesion.tenantId, async (tx) => {
    // 1. Quién autoriza: quien está en la caja, si puede; si no, la persona elegida con su PIN.
    const quien = await quienAutoriza(tx, sesion, { supervisorId, pin });
    if ('error' in quien) return quien;
    const autoriza = quien.usuario;

    // 2. Describir lo que se quita con el nombre y el precio de cada producto.
    const descripcion = await describirProductos(tx, productos);
    if ('error' in descripcion) return descripcion;

    // 3. Dejarlo en la auditoría: quien estaba en la caja hizo la acción y otro la autorizó.
    await registrarAuditoria(tx, sesion, {
      accion: ACCION_AUDITADA[accion],
      entidad: 'ventas',
      detalle: {
        autorizadoPor: autoriza,
        productos: descripcion.productos,
        total: descripcion.total,
      },
    });
    return { autorizadoPor: autoriza };
  });

  if ('error' in resultado) throw resultado.error;
  return resultado;
}

/**
 * Quién autoriza una acción de la caja: quien está en la caja, si puede autorizar y no eligió a
 * otro; si no, la persona elegida, con su PIN.
 *
 * Devuelve el error en vez de lanzarlo: quien llama lo lanza cuando la transacción ya terminó,
 * para que se guarde el intento fallido del PIN (lanzar dentro desharía ese cambio).
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {{ supervisorId?: string, pin?: string }} datos
 * @returns {Promise<{ usuario: { id: string, nombre: string } } | { error: AppError }>}
 */
export async function quienAutoriza(tx, sesion, { supervisorId, pin }) {
  if (supervisorId === undefined && puedeAutorizar(sesion.rol)) {
    const usuario = await tx.usuario.findUniqueOrThrow({
      where: { id: sesion.usuarioId },
      select: { id: true, nombre: true },
    });
    return { usuario };
  }
  if (supervisorId === undefined || pin === undefined) {
    return {
      error: new AppError(422, 'PIN_REQUERIDO', 'Esta acción la autoriza un supervisor con su PIN'),
    };
  }
  return verificarPin(tx, supervisorId, pin);
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * Verifica el PIN de quien autoriza. Un PIN equivocado suma un intento; al llegar al máximo,
 * el PIN se bloquea unos minutos. Uno correcto reinicia la cuenta.
 * @param {TransaccionPrisma} tx
 * @param {string} usuarioId
 * @param {string} pin
 * @returns {Promise<{ usuario: { id: string, nombre: string } } | { error: AppError }>}
 */
async function verificarPin(tx, usuarioId, pin) {
  // 1. Debe ser alguien activo que autoriza en la caja y que ya tiene PIN.
  const usuario = await tx.usuario.findUnique({
    where: { id: usuarioId },
    select: {
      id: true,
      nombre: true,
      rol: true,
      activo: true,
      pinHash: true,
      intentosPin: true,
      pinBloqueadoHasta: true,
    },
  });
  if (
    !usuario ||
    !usuario.activo ||
    !AUTORIZAN_EN_LA_CAJA.some((rol) => rol === usuario.rol) ||
    !usuario.pinHash
  ) {
    return {
      error: new AppError(
        404,
        'AUTORIZADOR_NO_ENCONTRADO',
        'Esa persona no puede autorizar: debe ser supervisor, administrador o dueño y tener PIN',
      ),
    };
  }

  // 2. Un PIN bloqueado no sirve, ni siquiera el correcto.
  if (usuario.pinBloqueadoHasta && usuario.pinBloqueadoHasta > new Date()) {
    return { error: errorPinBloqueado(usuario.nombre) };
  }

  // 3. PIN incorrecto: sumar el intento y bloquear si llegó al máximo.
  if (!(await verificarContrasena(usuario.pinHash, pin))) {
    const quedan = await registrarPinFallido(tx, usuario);
    return {
      error:
        quedan > 0
          ? new AppError(
              422,
              'PIN_INCORRECTO',
              `El PIN no es correcto. ${quedan === 1 ? 'Queda 1 intento' : `Quedan ${quedan} intentos`}.`,
            )
          : errorPinBloqueado(usuario.nombre),
    };
  }

  // 4. PIN correcto: reiniciar la cuenta de intentos.
  if (usuario.intentosPin > 0) {
    await tx.usuario.update({ where: { id: usuario.id }, data: { intentosPin: 0 } });
  }
  return { usuario: { id: usuario.id, nombre: usuario.nombre } };
}

/**
 * Suma un intento fallido del PIN y, si llegó al máximo, lo bloquea.
 * @param {TransaccionPrisma} tx
 * @param {{ id: string, nombre: string }} usuario
 * @returns {Promise<number>} Intentos que le quedan (0 si quedó bloqueado).
 */
async function registrarPinFallido(tx, usuario) {
  // `increment` suma en la base, así dos intentos simultáneos no se pisan.
  const { intentosPin, tenantId } = await tx.usuario.update({
    where: { id: usuario.id },
    data: { intentosPin: { increment: 1 } },
  });
  if (intentosPin < MAXIMO_INTENTOS_PIN) return MAXIMO_INTENTOS_PIN - intentosPin;

  await tx.usuario.update({
    where: { id: usuario.id },
    data: {
      intentosPin: 0,
      pinBloqueadoHasta: new Date(Date.now() + MINUTOS_BLOQUEO_PIN * 60 * 1000),
    },
  });
  logger.warn({ tenantId, usuarioId: usuario.id }, 'PIN bloqueado por intentos fallidos');
  return 0;
}

/** @param {string} nombre */
function errorPinBloqueado(nombre) {
  return new AppError(
    423,
    'PIN_BLOQUEADO',
    `El PIN de ${nombre} quedó bloqueado por intentos fallidos. Intenta de nuevo en ${MINUTOS_BLOQUEO_PIN} minutos o pide otra autorización`,
  );
}

/**
 * Nombre, cantidad y valor de lo que se quita, con el precio actual de cada producto.
 * @param {TransaccionPrisma} tx
 * @param {{ productoId: string, cantidad: string }[]} productos
 * @returns {Promise<{ productos: { nombre: string, cantidad: string, valor: string }[],
 *   total: string } | { error: AppError }>}
 */
async function describirProductos(tx, productos) {
  const ids = [...new Set(productos.map((producto) => producto.productoId))];
  const encontrados = await tx.producto.findMany({
    where: { id: { in: ids } },
    select: { id: true, nombre: true, precio: true },
  });
  if (encontrados.length !== ids.length) {
    return { error: new AppError(404, 'PRODUCTO_NO_ENCONTRADO', 'El producto no existe') };
  }

  const porId = new Map(encontrados.map((producto) => [producto.id, producto]));
  const descritos = productos.map(({ productoId, cantidad }) => {
    const { nombre, precio } = /** @type {(typeof encontrados)[number]} */ (porId.get(productoId));
    const valor = redondearMonto(aDecimal(precio).times(cantidad));
    return { nombre, cantidad, valor: valor.toFixed(2) };
  });
  return {
    productos: descritos,
    total: sumar(descritos.map((descrito) => descrito.valor)).toFixed(2),
  };
}
