// @ts-check
// Las compras a proveedores de un supermercado (SuperZenda): la mercancía que llega, con lo que
// costó cada producto.
//
// Una compra:
// - Sube las existencias de los productos que controlan inventario (queda en el kardex).
// - Deja al día el costo de cada producto (el último costo), para el margen y el precio.
// - De contado queda pagada; a crédito queda en cuentas por pagar hasta que se le pague al
//   proveedor, de una vez o con abonos.
//
// Regla pendiente con el contador: el costo es lo que se le paga al proveedor por una unidad.
// Si ese valor trae IVA que el negocio puede descontar, se define cuando se valide el IVA.
import { Prisma } from '@prisma/client';
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { aDecimal, formatearPesos, redondearMonto, sumar } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import {
  diasEntre,
  fechaParaLaBase,
  hoyEnColombia,
  rangoDeDias,
  sumarDias,
  textoDeFecha,
} from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';
import { moverStock } from '../inventario/movimientos.js';
import { errorProveedorNoEncontrado } from '../proveedores/proveedores.service.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */

/** Compras que trae la lista, de la más reciente a la más antigua. */
const MAXIMO_EN_LA_LISTA = 200;

/** La clave de idempotencia es de la app que registró la compra: no se devuelve. */
const SIN_LA_CLAVE = /** @type {const} */ ({ claveIdempotencia: true });

/** Lo que se lee de una compra para la lista. */
const INCLUIR_EN_LA_LISTA = /** @type {const} */ ({
  proveedor: { select: { id: true, nombre: true } },
  _count: { select: { items: true } },
});

/** Lo que se lee de una compra para verla completa. */
const INCLUIR_EN_EL_DETALLE = /** @type {const} */ ({
  proveedor: { select: { id: true, nombre: true, nit: true, plazoDias: true } },
  registradaPor: { select: { id: true, nombre: true } },
  items: {
    orderBy: { producto: { nombre: 'asc' } },
    include: { producto: { select: { nombre: true, unidad: true } } },
  },
  pagos: {
    orderBy: { creadoEn: 'asc' },
    include: { registradoPor: { select: { id: true, nombre: true } } },
  },
});

/**
 * @typedef {object} DatosCompra
 * @property {string} claveIdempotencia
 * @property {string} proveedorId
 * @property {string} [numeroFactura]
 * @property {'contado' | 'credito'} formaPago
 * @property {string} [venceEl] AAAA-MM-DD
 * @property {string} [notas]
 * @property {{ productoId: string, cantidad: string, costoUnitario: string }[]} items
 */

// ───────────────────────────── Consultas ─────────────────────────────

/**
 * Las compras, de la más reciente a la más antigua (máximo 200).
 * @param {DatosSesion} sesion
 * @param {{ proveedorId?: string, desde?: string, hasta?: string, porPagar?: boolean }} filtros
 */
export function listarCompras(sesion, { proveedorId, desde, hasta, porPagar }) {
  /** @type {import('@prisma/client').Prisma.CompraWhereInput} */
  const donde = {};
  if (proveedorId) donde.proveedorId = proveedorId;
  if (porPagar !== undefined) donde.saldo = porPagar ? { gt: 0 } : { equals: 0 };
  if (desde || hasta) {
    const { inicio, fin } = rangoDeDias(desde ?? '2000-01-01', hasta ?? hoyEnColombia());
    donde.creadoEn = { gte: inicio, lt: fin };
  }
  return conNegocio(sesion.tenantId, async (tx) => {
    const compras = await tx.compra.findMany({
      where: donde,
      orderBy: { creadoEn: 'desc' },
      take: MAXIMO_EN_LA_LISTA,
      include: INCLUIR_EN_LA_LISTA,
      omit: SIN_LA_CLAVE,
    });
    return compras.map(presentarEnLaLista);
  });
}

/**
 * Cuentas por pagar: las compras con saldo, de la que vence primero a la última, con el total
 * que se debe y cuánto de eso ya venció.
 * @param {DatosSesion} sesion
 */
export function listarPorPagar(sesion) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const compras = (
      await tx.compra.findMany({
        where: { saldo: { gt: 0 } },
        orderBy: [{ venceEl: 'asc' }, { creadoEn: 'asc' }],
        include: INCLUIR_EN_LA_LISTA,
        omit: SIN_LA_CLAVE,
      })
    ).map(presentarEnLaLista);
    const vencidas = compras.filter((compra) => compra.estado === 'vencida');
    return {
      porPagar: sumar(compras.map((compra) => compra.saldo)).toFixed(2),
      vencido: sumar(vencidas.map((compra) => compra.saldo)).toFixed(2),
      compras,
    };
  });
}

/**
 * Una compra completa: sus productos, sus pagos y quién la registró.
 * @param {DatosSesion} sesion
 * @param {string} id
 * @throws {AppError} 404 COMPRA_NO_ENCONTRADA.
 */
export function obtenerCompra(sesion, id) {
  return conNegocio(sesion.tenantId, (tx) => leerDetalle(tx, id));
}

// ───────────────────────────── Registrar una compra ─────────────────────────────

/**
 * Registra la mercancía que llegó de un proveedor. Si la misma compra llega dos veces (la app
 * reintentó), se devuelve la primera sin repetir nada.
 * @param {DatosSesion} sesion
 * @param {DatosCompra} datos
 * @returns {Promise<{ compra: object, repetida: boolean,
 *   sinInventario: { productoId: string, nombre: string }[],
 *   costosCambiados: CostoCambiado[] }>}
 * @throws {AppError} 404 PROVEEDOR_NO_ENCONTRADO o PRODUCTO_NO_ENCONTRADO; 422
 *   PROVEEDOR_INACTIVO o COMPRA_SIN_VALOR.
 */
export async function crearCompra(sesion, datos) {
  try {
    return await conNegocio(
      sesion.tenantId,
      async (tx) => {
        // 1. Idempotencia: si la compra ya llegó, se devuelve tal cual.
        const existente = await buscarPorClave(tx, datos.claveIdempotencia);
        if (existente) return compraRepetida(existente);
        return registrarCompra(tx, sesion, datos);
      },
      // Una compra grande trae cientos de productos.
      { timeout: 30_000 },
    );
  } catch (error) {
    // Dos envíos simultáneos de la misma compra: el índice único frena al segundo.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const existente = await conNegocio(sesion.tenantId, (tx) =>
        buscarPorClave(tx, datos.claveIdempotencia),
      );
      if (existente) return compraRepetida(existente);
    }
    throw error;
  }
}

/**
 * @typedef {object} CostoCambiado
 * @property {string} productoId
 * @property {string} nombre
 * @property {string | null} costoAnterior Null si el producto no tenía costo.
 * @property {string} costoNuevo
 * @property {string} precio El precio de venta actual, para revisar el margen.
 */

/**
 * Los pasos de una compra nueva, dentro de la transacción.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {DatosCompra} datos
 */
async function registrarCompra(tx, sesion, datos) {
  const { tenantId, usuarioId } = sesion;

  // 2. El proveedor debe existir y estar activo.
  const proveedor = await tx.proveedor.findUnique({ where: { id: datos.proveedorId } });
  if (!proveedor) throw errorProveedorNoEncontrado();
  if (!proveedor.activo) {
    throw new AppError(422, 'PROVEEDOR_INACTIVO', `${proveedor.nombre} está desactivado`);
  }

  // 3. Los productos deben ser del negocio (RLS deja ver solo los suyos).
  const productos = await tx.producto.findMany({
    where: { id: { in: datos.items.map((item) => item.productoId) } },
    select: { id: true, nombre: true, controlaStock: true, costo: true, precio: true },
  });
  const porId = new Map(productos.map((producto) => [producto.id, producto]));
  if (porId.size !== datos.items.length) {
    throw new AppError(404, 'PRODUCTO_NO_ENCONTRADO', 'Un producto de la compra no existe');
  }

  // 4. El valor de cada línea (cantidad × costo, al centavo) y el total.
  const lineas = datos.items.map((item) => ({
    ...item,
    producto: /** @type {(typeof productos)[number]} */ (porId.get(item.productoId)),
    subtotal: redondearMonto(aDecimal(item.cantidad).times(item.costoUnitario)),
  }));
  const total = sumar(lineas.map((linea) => linea.subtotal));
  if (!total.greaterThan(0)) {
    throw new AppError(422, 'COMPRA_SIN_VALOR', 'La compra no puede valer $ 0');
  }

  // 5. La compra. A crédito vence en la fecha que se escribió o a los días de plazo del
  //    proveedor; de contado queda pagada.
  const aCredito = datos.formaPago === 'credito';
  const venceEl = aCredito
    ? (datos.venceEl ?? sumarDias(hoyEnColombia(), proveedor.plazoDias))
    : null;
  const compra = await tx.compra.create({
    data: {
      tenantId,
      proveedorId: proveedor.id,
      numeroFactura: datos.numeroFactura,
      formaPago: datos.formaPago,
      venceEl: venceEl ? fechaParaLaBase(venceEl) : null,
      total,
      saldo: aCredito ? total : 0,
      notas: datos.notas,
      registradaPorId: usuarioId,
      claveIdempotencia: datos.claveIdempotencia,
      items: {
        create: lineas.map((linea) => ({
          tenantId,
          productoId: linea.productoId,
          cantidad: linea.cantidad,
          costoUnitario: linea.costoUnitario,
          subtotal: linea.subtotal,
        })),
      },
    },
  });

  // 6. Las existencias (solo de los productos que controlan inventario) y el último costo.
  /** @type {{ productoId: string, nombre: string }[]} */
  const sinInventario = [];
  /** @type {CostoCambiado[]} */
  const costosCambiados = [];
  for (const { producto, cantidad, costoUnitario } of lineas) {
    if (producto.controlaStock) {
      await moverStock(tx, {
        tenantId,
        productoId: producto.id,
        compraId: compra.id,
        usuarioId,
        tipo: 'compra',
        cantidad: aDecimal(cantidad),
        costoUnitario,
      });
    } else {
      sinInventario.push({ productoId: producto.id, nombre: producto.nombre });
    }

    // Una línea a $ 0 (una bonificación del proveedor) no cambia el costo del producto.
    const costoNuevo = aDecimal(costoUnitario);
    const cambia =
      costoNuevo.greaterThan(0) && !(producto.costo && costoNuevo.equals(producto.costo));
    if (cambia) {
      await tx.producto.update({ where: { id: producto.id }, data: { costo: costoNuevo } });
      costosCambiados.push({
        productoId: producto.id,
        nombre: producto.nombre,
        costoAnterior: producto.costo ? producto.costo.toFixed(2) : null,
        costoNuevo: costoNuevo.toFixed(2),
        precio: producto.precio.toFixed(2),
      });
    }
  }

  // 7. Queda en la auditoría: mueve existencias, costos y lo que se le debe al proveedor.
  await registrarAuditoria(tx, sesion, {
    accion: ACCIONES.CREAR_COMPRA,
    entidad: 'compras',
    entidadId: compra.id,
    detalle: {
      proveedor: proveedor.nombre,
      numeroFactura: datos.numeroFactura ?? null,
      formaPago: datos.formaPago,
      venceEl,
      total: total.toFixed(2),
      productos: lineas.length,
      costosCambiados: costosCambiados.length,
    },
  });

  return {
    compra: await leerDetalle(tx, compra.id),
    repetida: false,
    sinInventario,
    costosCambiados,
  };
}

/**
 * La compra que ya había llegado con esa clave, completa, o null.
 * @param {TransaccionPrisma} tx
 * @param {string} claveIdempotencia
 */
async function buscarPorClave(tx, claveIdempotencia) {
  const compra = await tx.compra.findFirst({
    where: { claveIdempotencia },
    select: { id: true },
  });
  return compra ? leerDetalle(tx, compra.id) : null;
}

/**
 * Respuesta de una compra que ya había llegado: la misma, sin repetir avisos.
 * @param {object} compra
 */
function compraRepetida(compra) {
  return { compra, repetida: true, sinInventario: [], costosCambiados: [] };
}

// ───────────────────────────── Pagarle al proveedor ─────────────────────────────

/**
 * Registra un pago o un abono a una compra a crédito y baja su saldo.
 * @param {DatosSesion} sesion
 * @param {string} id
 * @param {{ monto: string, metodo: 'efectivo' | 'tarjeta' | 'transferencia' | 'otro',
 *   nota?: string }} datos
 * @throws {AppError} 404 COMPRA_NO_ENCONTRADA; 409 COMPRA_PAGADA; 422 PAGO_MAYOR_AL_SALDO.
 */
export function pagarCompra(sesion, id, datos) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Bloquear la compra: dos abonos al mismo tiempo no deben pasar del saldo.
    await tx.$queryRaw`SELECT id FROM compras WHERE id = ${id}::uuid FOR UPDATE`;
    const compra = await tx.compra.findUnique({
      where: { id },
      include: { proveedor: { select: { nombre: true } } },
    });
    if (!compra) throw errorCompraNoEncontrada();

    // 2. Que deba algo y que el pago no pase de lo que debe.
    if (compra.saldo.isZero()) {
      throw new AppError(409, 'COMPRA_PAGADA', 'Esta compra ya está pagada');
    }
    const monto = aDecimal(datos.monto);
    if (monto.greaterThan(compra.saldo)) {
      throw new AppError(
        422,
        'PAGO_MAYOR_AL_SALDO',
        `Se deben ${formatearPesos(compra.saldo)}: no se puede pagar más`,
      );
    }

    // 3. El pago y el saldo nuevo.
    const saldoNuevo = aDecimal(compra.saldo).minus(monto);
    await tx.pagoProveedor.create({
      data: {
        tenantId: sesion.tenantId,
        compraId: id,
        monto,
        metodo: datos.metodo,
        nota: datos.nota,
        registradoPorId: sesion.usuarioId,
      },
    });
    await tx.compra.update({ where: { id }, data: { saldo: saldoNuevo } });

    // 4. Queda en la auditoría: es plata que sale del negocio.
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.PAGAR_PROVEEDOR,
      entidad: 'compras',
      entidadId: id,
      detalle: {
        proveedor: compra.proveedor.nombre,
        numeroFactura: compra.numeroFactura,
        monto: monto.toFixed(2),
        metodo: datos.metodo,
        saldoAnterior: compra.saldo.toFixed(2),
        saldoNuevo: saldoNuevo.toFixed(2),
      },
    });

    return leerDetalle(tx, id);
  });
}

// ───────────────────────────── Cómo se muestra una compra ─────────────────────────────

/**
 * Una compra completa.
 * @param {TransaccionPrisma} tx
 * @param {string} id
 */
async function leerDetalle(tx, id) {
  const compra = await tx.compra.findUnique({
    where: { id },
    include: INCLUIR_EN_EL_DETALLE,
    omit: SIN_LA_CLAVE,
  });
  if (!compra) throw errorCompraNoEncontrada();
  const { venceEl, ...resto } = compra;
  return { ...resto, ...estadoDelPago(compra.saldo, venceEl) };
}

/**
 * Una compra en una lista: sin sus productos, con cuántos son.
 * @param {any} compra
 */
function presentarEnLaLista({ _count, venceEl, ...compra }) {
  return { ...compra, productos: _count.items, ...estadoDelPago(compra.saldo, venceEl) };
}

/**
 * Si la compra está pagada, por pagar o vencida, y en cuántos días vence (negativo si ya
 * venció; null si no tiene vencimiento).
 * @param {import('@prisma/client').Prisma.Decimal} saldo
 * @param {Date | null} venceEl
 */
export function estadoDelPago(saldo, venceEl) {
  const vence = venceEl ? textoDeFecha(venceEl) : null;
  const diasParaVencer = vence && !saldo.isZero() ? diasEntre(hoyEnColombia(), vence) : null;
  /** @type {'pagada' | 'por_pagar' | 'vencida'} */
  let estado = 'por_pagar';
  if (saldo.isZero()) estado = 'pagada';
  else if (diasParaVencer !== null && diasParaVencer < 0) estado = 'vencida';
  return { venceEl: vence, estado, diasParaVencer };
}

/** Error de una compra que no existe en el negocio. */
export function errorCompraNoEncontrada() {
  return new AppError(404, 'COMPRA_NO_ENCONTRADA', 'La compra no existe');
}
