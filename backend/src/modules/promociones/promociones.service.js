// @ts-check
// Promociones de SuperZenda: la gerencia las crea por producto (descuento %, lleve N pague M o
// precio por cantidad), con fechas opcionales, y la caja las aplica sola al vender (ver
// aplicarPromociones y calculoPromociones.js). Crearlas, cambiarlas y borrarlas queda en la
// auditoría. Borrar una no cambia las ventas que ya la usaron.
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { aDecimal } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { hoyEnColombia } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';
import { mejorPromocion } from './calculoPromociones.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('zod').infer<typeof import('./promociones.schemas.js').esquemaPromocion>} DatosPromocion */

/** Lo que necesita la caja de una promoción para calcularla. */
const PARA_LA_CAJA = /** @type {const} */ ({
  id: true,
  productoId: true,
  nombre: true,
  tipo: true,
  porcentaje: true,
  lleve: true,
  pague: true,
  cantidadMinima: true,
  precioPromocion: true,
});

// ───────────────────────────── Para la gerencia ─────────────────────────────

/**
 * Todas las promociones, de la más reciente a la más antigua, con su producto y su estado de hoy:
 * vigente, programada (aún no empieza), vencida o pausada.
 * @param {DatosSesion} sesion
 */
export function listarPromociones(sesion) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const promociones = await tx.promocion.findMany({
      orderBy: { creadoEn: 'desc' },
      include: { producto: { select: { id: true, nombre: true, precio: true, unidad: true } } },
    });
    const hoy = hoyEnColombia();
    return promociones.map((promocion) => presentar(promocion, hoy));
  });
}

/**
 * Crea una promoción.
 * @param {DatosSesion} sesion
 * @param {DatosPromocion} datos
 * @throws {AppError} 404 PRODUCTO_NO_ENCONTRADO.
 */
export function crearPromocion(sesion, datos) {
  return conNegocio(sesion.tenantId, async (tx) => {
    await exigirProducto(tx, datos.productoId);
    const promocion = await tx.promocion.create({
      data: { tenantId: sesion.tenantId, ...paraGuardar(datos) },
      include: { producto: { select: { id: true, nombre: true, precio: true, unidad: true } } },
    });
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.CREAR_PROMOCION,
      entidad: 'promociones',
      entidadId: promocion.id,
      detalle: { nombre: promocion.nombre, producto: promocion.producto.nombre },
    });
    return presentar(promocion, hoyEnColombia());
  });
}

/**
 * Cambia una promoción (se manda completa). Las ventas que ya la usaron no cambian.
 * @param {DatosSesion} sesion
 * @param {string} id
 * @param {DatosPromocion} datos
 * @throws {AppError} 404 PROMOCION_NO_ENCONTRADA o PRODUCTO_NO_ENCONTRADO.
 */
export function actualizarPromocion(sesion, id, datos) {
  return conNegocio(sesion.tenantId, async (tx) => {
    await exigirPromocion(tx, id);
    await exigirProducto(tx, datos.productoId);
    const promocion = await tx.promocion.update({
      where: { id },
      data: paraGuardar(datos),
      include: { producto: { select: { id: true, nombre: true, precio: true, unidad: true } } },
    });
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.EDITAR_PROMOCION,
      entidad: 'promociones',
      entidadId: id,
      detalle: {
        nombre: promocion.nombre,
        producto: promocion.producto.nombre,
        activa: promocion.activa,
      },
    });
    return presentar(promocion, hoyEnColombia());
  });
}

/**
 * Borra una promoción. Las ventas que la usaron conservan su descuento.
 * @param {DatosSesion} sesion
 * @param {string} id
 * @throws {AppError} 404 PROMOCION_NO_ENCONTRADA.
 */
export function eliminarPromocion(sesion, id) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const promocion = await exigirPromocion(tx, id);
    await tx.promocion.delete({ where: { id } });
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.ELIMINAR_PROMOCION,
      entidad: 'promociones',
      entidadId: id,
      detalle: { nombre: promocion.nombre },
    });
  });
}

// ───────────────────────────── En la caja ─────────────────────────────

/**
 * Las promociones que rigen hoy, para que la caja muestre el total con ellas.
 * @param {DatosSesion} sesion
 */
export function promocionesDeHoy(sesion) {
  return conNegocio(sesion.tenantId, async (tx) =>
    (await vigentes(tx)).map((promocion) => ({
      ...promocion,
      porcentaje: promocion.porcentaje?.toFixed(2) ?? null,
      cantidadMinima: promocion.cantidadMinima?.toString() ?? null,
      precioPromocion: promocion.precioPromocion?.toFixed(2) ?? null,
    })),
  );
}

/**
 * Aplica las promociones de hoy a los productos de una venta: a cada producto, la que más le
 * descuenta, contando toda su cantidad (aunque venga en varias líneas, como lo pesado). El
 * descuento se reparte entre sus líneas en orden, sin pasar de lo que vale cada una.
 * Cambia las filas: les pone `descuento` y `promocionId`.
 * @param {TransaccionPrisma} tx
 * @param {{ productoId: string, cantidad: any, precioUnitario: any, descuento?: any,
 *   promocionId?: string | null }[]} filas
 * @param {Map<string, { unidad: string }>} productos
 */
export async function aplicarPromociones(tx, filas, productos) {
  const ids = [...new Set(filas.map((fila) => fila.productoId))];
  const deHoy = await vigentes(tx, ids);
  if (!deHoy.length) return;

  for (const productoId of ids) {
    const suyas = deHoy.filter((promocion) => promocion.productoId === productoId);
    if (!suyas.length) continue;
    const lineas = filas.filter((fila) => fila.productoId === productoId);
    const cantidad = lineas.reduce((total, fila) => total.plus(fila.cantidad), aDecimal(0));
    const mejor = mejorPromocion(suyas, {
      precio: lineas[0].precioUnitario,
      cantidad,
      unidad: productos.get(productoId)?.unidad ?? 'unidad',
    });
    if (!mejor) continue;

    let porRepartir = mejor.descuento;
    for (const fila of lineas) {
      if (!porRepartir.greaterThan(0)) break;
      const parte = porRepartir.lessThan(aDecimal(fila.precioUnitario).times(fila.cantidad))
        ? porRepartir
        : aDecimal(fila.precioUnitario).times(fila.cantidad);
      fila.descuento = parte;
      fila.promocionId = mejor.promocion.id;
      porRepartir = porRepartir.minus(parte);
    }
  }
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * Las promociones activas cuyo rango de fechas incluye hoy (hora de Colombia).
 * @param {TransaccionPrisma} tx
 * @param {string[]} [productoIds] Solo las de estos productos.
 */
function vigentes(tx, productoIds) {
  const hoy = new Date(`${hoyEnColombia()}T00:00:00Z`);
  return tx.promocion.findMany({
    where: {
      activa: true,
      ...(productoIds ? { productoId: { in: productoIds } } : {}),
      AND: [
        { OR: [{ desde: null }, { desde: { lte: hoy } }] },
        { OR: [{ hasta: null }, { hasta: { gte: hoy } }] },
      ],
    },
    select: PARA_LA_CAJA,
  });
}

/**
 * Los datos de una promoción como se guardan: solo los de su tipo (los demás en null).
 * @param {DatosPromocion} datos
 */
function paraGuardar(datos) {
  /** @param {string | null | undefined} dia */
  const comoFecha = (dia) => (dia ? new Date(`${dia}T00:00:00Z`) : null);
  return {
    productoId: datos.productoId,
    nombre: datos.nombre,
    tipo: datos.tipo,
    porcentaje: datos.tipo === 'descuento' ? datos.porcentaje : null,
    lleve: datos.tipo === 'lleve_pague' ? datos.lleve : null,
    pague: datos.tipo === 'lleve_pague' ? datos.pague : null,
    cantidadMinima: datos.tipo === 'precio_por_cantidad' ? datos.cantidadMinima : null,
    precioPromocion: datos.tipo === 'precio_por_cantidad' ? datos.precioPromocion : null,
    desde: comoFecha(datos.desde),
    hasta: comoFecha(datos.hasta),
    activa: datos.activa ?? true,
  };
}

/**
 * Una promoción para responder: fechas AAAA-MM-DD, dinero con centavos y su estado de hoy.
 * @param {any} promocion
 * @param {string} hoy AAAA-MM-DD
 */
function presentar(promocion, hoy) {
  /** @param {Date | null} fecha */
  const dia = (fecha) => fecha?.toISOString().slice(0, 10) ?? null;
  const desde = dia(promocion.desde);
  const hasta = dia(promocion.hasta);
  const estado = !promocion.activa
    ? 'pausada'
    : desde && desde > hoy
      ? 'programada'
      : hasta && hasta < hoy
        ? 'vencida'
        : 'vigente';
  return {
    ...promocion,
    porcentaje: promocion.porcentaje?.toFixed(2) ?? null,
    cantidadMinima: promocion.cantidadMinima?.toString() ?? null,
    precioPromocion: promocion.precioPromocion?.toFixed(2) ?? null,
    desde,
    hasta,
    estado,
    producto: { ...promocion.producto, precio: promocion.producto.precio.toFixed(2) },
  };
}

/**
 * @param {TransaccionPrisma} tx
 * @param {string} productoId
 */
async function exigirProducto(tx, productoId) {
  const producto = await tx.producto.findUnique({
    where: { id: productoId },
    select: { id: true },
  });
  if (!producto) throw new AppError(404, 'PRODUCTO_NO_ENCONTRADO', 'El producto no existe');
}

/**
 * @param {TransaccionPrisma} tx
 * @param {string} id
 */
async function exigirPromocion(tx, id) {
  const promocion = await tx.promocion.findUnique({ where: { id } });
  if (!promocion) {
    throw new AppError(404, 'PROMOCION_NO_ENCONTRADA', 'La promoción no existe');
  }
  return promocion;
}
