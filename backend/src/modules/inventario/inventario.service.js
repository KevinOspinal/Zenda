// @ts-check
// Consulta de inventario y registro de compras y ajustes. En SuperZenda, además, el kardex de
// cada producto, las mermas (lo que se pierde) y los conteos (lo que hay de verdad).
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { aDecimal } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { hoyEnColombia, rangoDeDias } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';
import { moverStock } from './movimientos.js';

/** Movimientos que trae el kardex, del más reciente al más antiguo. */
const MAXIMO_EN_EL_KARDEX = 300;

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */

/**
 * Productos que controlan inventario con su stock actual. Los de stock negativo
 * (vendidos sin existencias registradas) aparecen primero para corregirlos.
 * @param {DatosSesion} sesion
 */
export function listarInventario(sesion) {
  return conNegocio(sesion.tenantId, (tx) =>
    tx.producto.findMany({
      where: { controlaStock: true },
      orderBy: [{ stock: 'asc' }, { nombre: 'asc' }],
      select: {
        id: true,
        nombre: true,
        stock: true,
        activo: true,
        // SuperZenda: cómo se vende (unidad, kilo...) y desde cuánto avisar que se agota.
        unidad: true,
        stockMinimo: true,
      },
    }),
  );
}

/**
 * Últimos movimientos de un producto, del más reciente al más antiguo.
 * @param {DatosSesion} sesion
 * @param {string} productoId
 */
export function listarMovimientos(sesion, productoId) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const producto = await tx.producto.findUnique({ where: { id: productoId } });
    if (!producto) throw errorProductoNoEncontrado();

    return tx.movimientoInventario.findMany({
      where: { productoId },
      orderBy: { fecha: 'desc' },
      take: 100,
      // También los ven el cajero y el supervisor: el costo solo va en el kardex (gerencia).
      omit: { costoUnitario: true },
    });
  });
}

/**
 * Registra una compra o un ajuste de inventario. Los ajustes quedan en la auditoría.
 * @param {DatosSesion} sesion
 * @param {{ tipo: 'compra', productoId: string, cantidad: string }
 *   | { tipo: 'ajuste', productoId: string, cantidad: string, motivo: string }} datos
 */
export function registrarMovimiento(sesion, datos) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. El producto debe ser del negocio y controlar inventario.
    const producto = await buscarConInventario(tx, datos.productoId);

    // 2. Registrar el movimiento y actualizar el stock.
    const actualizado = await moverStock(tx, {
      tenantId: sesion.tenantId,
      productoId: producto.id,
      usuarioId: sesion.usuarioId,
      tipo: datos.tipo,
      cantidad: aDecimal(datos.cantidad),
      motivo: datos.tipo === 'ajuste' ? datos.motivo : undefined,
    });

    // 3. Un ajuste manual queda en la auditoría con su motivo.
    if (datos.tipo === 'ajuste') {
      await registrarAuditoria(tx, sesion, {
        accion: ACCIONES.AJUSTAR_INVENTARIO,
        entidad: 'productos',
        entidadId: producto.id,
        detalle: {
          producto: producto.nombre,
          cantidad: datos.cantidad,
          motivo: datos.motivo,
          stockAnterior: producto.stock.toString(),
          stockNuevo: actualizado.stock.toString(),
        },
      });
    }

    return { productoId: producto.id, nombre: producto.nombre, stock: actualizado.stock };
  });
}

/**
 * Kardex de un producto: cada entrada y salida con el saldo que dejó, el costo de una unidad,
 * quién la hizo y de dónde vino (la venta, la compra y su proveedor, la merma o el conteo).
 * Del más reciente al más antiguo, máximo 300.
 * @param {DatosSesion} sesion
 * @param {string} productoId
 * @param {{ desde?: string, hasta?: string }} filtros
 * @throws {AppError} 404 NO_ENCONTRADO.
 */
export function obtenerKardex(sesion, productoId, { desde, hasta }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const producto = await tx.producto.findUnique({
      where: { id: productoId },
      select: {
        id: true,
        nombre: true,
        unidad: true,
        controlaStock: true,
        stock: true,
        costo: true,
        stockMinimo: true,
      },
    });
    if (!producto) throw errorProductoNoEncontrado();

    /** @type {import('@prisma/client').Prisma.MovimientoInventarioWhereInput} */
    const donde = { productoId };
    if (desde || hasta) {
      const { inicio, fin } = rangoDeDias(desde ?? '2000-01-01', hasta ?? hoyEnColombia());
      donde.fecha = { gte: inicio, lt: fin };
    }
    const movimientos = await tx.movimientoInventario.findMany({
      where: donde,
      // Con el id de desempate: dos movimientos del mismo instante salen siempre igual.
      orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
      take: MAXIMO_EN_EL_KARDEX,
      select: {
        id: true,
        fecha: true,
        tipo: true,
        cantidad: true,
        saldo: true,
        costoUnitario: true,
        motivo: true,
        causaMerma: true,
        pedidoId: true,
        usuario: { select: { id: true, nombre: true } },
        compra: {
          select: { id: true, numeroFactura: true, proveedor: { select: { nombre: true } } },
        },
      },
    });
    return { producto, movimientos };
  });
}

/**
 * Registra lo que se pierde de un producto (vencido, dañado, consumo interno u otro): sale del
 * inventario, al costo del producto, y queda en la auditoría.
 * @param {DatosSesion} sesion
 * @param {{ productoId: string, cantidad: string,
 *   causa: 'vencido' | 'danado' | 'consumo_interno' | 'otro', nota?: string }} datos
 * @throws {AppError} 404 NO_ENCONTRADO; 422 PRODUCTO_SIN_INVENTARIO.
 */
export function registrarMerma(sesion, datos) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. El producto debe ser del negocio y controlar inventario.
    const producto = await buscarConInventario(tx, datos.productoId);

    // 2. Sale del inventario.
    const actualizado = await moverStock(tx, {
      tenantId: sesion.tenantId,
      productoId: producto.id,
      usuarioId: sesion.usuarioId,
      tipo: 'merma',
      cantidad: aDecimal(datos.cantidad).negated(),
      causaMerma: datos.causa,
      motivo: datos.nota,
    });

    // 3. Queda en la auditoría: una merma puede ocultar un faltante.
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.REGISTRAR_MERMA,
      entidad: 'productos',
      entidadId: producto.id,
      detalle: {
        producto: producto.nombre,
        cantidad: datos.cantidad,
        causa: datos.causa,
        nota: datos.nota ?? null,
        // Lo que se perdió, al costo del producto (null si no tiene costo).
        valor: producto.costo ? aDecimal(datos.cantidad).times(producto.costo).toFixed(2) : null,
        stockAnterior: producto.stock.toString(),
        stockNuevo: actualizado.stock.toString(),
      },
    });

    return { productoId: producto.id, nombre: producto.nombre, stock: actualizado.stock };
  });
}

/**
 * Registra un conteo físico: lo que se contó de cada producto. Donde no coincide con lo que
 * dice el sistema, se ajusta con un movimiento "conteo" por la diferencia.
 * @param {DatosSesion} sesion
 * @param {{ items: { productoId: string, contado: string }[], nota?: string }} datos
 * @throws {AppError} 404 NO_ENCONTRADO; 422 PRODUCTO_SIN_INVENTARIO.
 */
export function registrarConteo(sesion, datos) {
  return conNegocio(
    sesion.tenantId,
    async (tx) => {
      // 1. Bloquear los productos contados: una venta en este instante no debe cambiar el
      //    stock entre que se lee y se ajusta (la diferencia sería otra).
      const ids = datos.items.map((item) => item.productoId);
      await tx.$queryRaw`SELECT id FROM productos WHERE id = ANY(${ids}::uuid[]) FOR UPDATE`;
      const productos = await tx.producto.findMany({
        where: { id: { in: ids } },
        select: { id: true, nombre: true, controlaStock: true, stock: true },
      });
      const porId = new Map(productos.map((producto) => [producto.id, producto]));
      if (porId.size !== ids.length) throw errorProductoNoEncontrado();
      const sinInventario = productos.filter((producto) => !producto.controlaStock);
      if (sinInventario.length > 0) {
        throw new AppError(
          422,
          'PRODUCTO_SIN_INVENTARIO',
          `No controlan inventario: ${sinInventario.map((producto) => producto.nombre).join(', ')}`,
        );
      }

      // 2. Ajustar solo lo que no coincide.
      const resultado = [];
      for (const { productoId, contado } of datos.items) {
        const producto = /** @type {(typeof productos)[number]} */ (porId.get(productoId));
        const diferencia = aDecimal(contado).minus(producto.stock);
        if (!diferencia.isZero()) {
          await moverStock(tx, {
            tenantId: sesion.tenantId,
            productoId,
            usuarioId: sesion.usuarioId,
            tipo: 'conteo',
            cantidad: diferencia,
            motivo: datos.nota ?? 'Conteo físico',
          });
        }
        resultado.push({
          productoId,
          nombre: producto.nombre,
          antes: producto.stock.toString(),
          contado: aDecimal(contado).toString(),
          diferencia: diferencia.toString(),
        });
      }
      const ajustados = resultado.filter((item) => item.diferencia !== '0');

      // 3. Queda en la auditoría, con cada diferencia.
      await registrarAuditoria(tx, sesion, {
        accion: ACCIONES.CONTAR_INVENTARIO,
        entidad: 'productos',
        entidadId: ajustados.length === 1 ? ajustados[0].productoId : undefined,
        detalle: {
          nota: datos.nota ?? null,
          productos: resultado.length,
          ajustados: ajustados.length,
          diferencias: ajustados.map(({ nombre, antes, contado, diferencia }) => ({
            producto: nombre,
            antes,
            contado,
            diferencia,
          })),
        },
      });

      return { contados: resultado.length, ajustados: ajustados.length, items: resultado };
    },
    // Un conteo grande trae cientos de productos.
    { timeout: 30_000 },
  );
}

/**
 * Un producto del negocio que controla inventario, o el error que corresponde.
 * @param {import('../../lib/negocio.js').TransaccionPrisma} tx
 * @param {string} productoId
 * @throws {AppError} 404 NO_ENCONTRADO; 422 PRODUCTO_SIN_INVENTARIO.
 */
async function buscarConInventario(tx, productoId) {
  const producto = await tx.producto.findUnique({ where: { id: productoId } });
  if (!producto) throw errorProductoNoEncontrado();
  if (!producto.controlaStock) {
    throw new AppError(
      422,
      'PRODUCTO_SIN_INVENTARIO',
      `"${producto.nombre}" no controla inventario`,
    );
  }
  return producto;
}

function errorProductoNoEncontrado() {
  return new AppError(404, 'NO_ENCONTRADO', 'El producto no existe');
}
