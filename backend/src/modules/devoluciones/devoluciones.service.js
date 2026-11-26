// @ts-check
// Devoluciones de SuperZenda: el cliente devuelve productos de una venta cobrada, o los cambia
// por otros. Las cuentas están en calculoDevoluciones.js; aquí se revisa, se guarda y se mueve
// todo lo demás:
// - Solo ventas cobradas con recibo de venta (las de factura electrónica se devuelven con nota
//   crédito, que llega con la facturación) y hasta 30 días después de la compra.
// - El efectivo sale del cajón del turno abierto de esta caja: no se saca más del que hay.
// - Si la hace un cajero, la autoriza un supervisor, administrador o dueño con su PIN.
// - Cada producto vuelve al inventario o, si llegó dañado, sale como merma.
// - Los puntos del cliente se ajustan con la parte que corresponde a lo devuelto.
// - Queda en la auditoría y tiene su número (el del comprobante de devolución).
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { aDecimal, formatearPesos, sumar } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { conNegocio } from '../../lib/negocio.js';
import { quienAutoriza } from '../autorizaciones/autorizaciones.service.js';
import { calcularResumen } from '../caja/caja.service.js';
import { buscarTurnoAbierto, exigirQuePuedaUsarElTurno } from '../caja/turnoAbierto.js';
import { moverStock } from '../inventario/movimientos.js';
import { ajustarPuntosPorDevolucion } from '../puntos/puntos.service.js';
import {
  DIAS_PARA_DEVOLVER,
  fechaLimiteParaDevolver,
  repartoDeLaDevolucion,
  valorDeLoDevuelto,
} from './calculoDevoluciones.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('../../lib/dinero.js').ValorDecimal} ValorDecimal */

/** Lo que se trae de una devolución: lo que lleva su comprobante. */
const CAMPOS_DEVOLUCION = /** @type {const} */ ({
  id: true,
  numero: true,
  valor: true,
  efectivo: true,
  puntosDevueltos: true,
  puntosQuitados: true,
  motivo: true,
  esCambio: true,
  encabezado: true,
  creadoEn: true,
  hechaPor: { select: { id: true, nombre: true } },
  autorizadaPor: { select: { id: true, nombre: true } },
  turno: { select: { caja: { select: { nombre: true } } } },
  pedido: {
    select: {
      id: true,
      numero: true,
      cerradoEn: true,
      recibo: { select: { numero: true } },
      cliente: { select: { nombre: true } },
    },
  },
  items: {
    select: {
      id: true,
      cantidad: true,
      valor: true,
      danado: true,
      producto: { select: { nombre: true, unidad: true } },
    },
    orderBy: { producto: { nombre: 'asc' } },
  },
});

/** Lo que se trae de la venta para devolver productos de ella. */
const CAMPOS_VENTA = /** @type {const} */ ({
  id: true,
  numero: true,
  estado: true,
  total: true,
  cerradoEn: true,
  clienteId: true,
  recibo: { select: { numero: true } },
  cliente: { select: { nombre: true } },
  pagos: { select: { metodo: true, monto: true } },
  items: {
    orderBy: { creadoEn: 'asc' },
    select: {
      id: true,
      productoId: true,
      cantidad: true,
      precioUnitario: true,
      descuento: true,
      producto: { select: { nombre: true, unidad: true } },
      promocion: { select: { nombre: true } },
    },
  },
});

/**
 * Lo que se puede devolver de una venta: cada producto con lo que ya se devolvió, las
 * devoluciones que ya tuvo y, si no se puede devolver nada, por qué.
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 * @throws {AppError} 404 VENTA_NO_ENCONTRADA.
 */
export function consultarVenta(sesion, pedidoId) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const venta = await tx.pedido.findUnique({ where: { id: pedidoId }, select: CAMPOS_VENTA });
    if (!venta) throw errorVentaNoEncontrada();
    const devuelto = await devueltoPorLinea(tx, pedidoId);
    const devoluciones = await tx.devolucion.findMany({
      where: { pedidoId },
      orderBy: { numero: 'asc' },
      select: {
        id: true,
        numero: true,
        valor: true,
        efectivo: true,
        esCambio: true,
        creadoEn: true,
      },
    });

    return {
      venta: {
        id: venta.id,
        numero: venta.numero,
        recibo: venta.recibo?.numero ?? null,
        cobradaEn: venta.cerradoEn,
        total: venta.total,
        cliente: venta.cliente?.nombre ?? null,
        pagadoConPuntos: pagadoConPuntos(venta).toFixed(2),
        devuelto: sumar(devoluciones.map((devolucion) => devolucion.valor)).toFixed(2),
        devolverHasta: venta.cerradoEn ? fechaLimiteParaDevolver(venta.cerradoEn) : null,
        // Si no se puede devolver nada, por qué (para decirlo en la caja).
        noSePuede: porQueNoSePuedeDevolver(venta, devuelto, new Date())?.message ?? null,
      },
      items: venta.items.map((item) => ({
        id: item.id,
        productoId: item.productoId,
        nombre: item.producto.nombre,
        unidad: item.producto.unidad,
        cantidad: item.cantidad,
        precioUnitario: item.precioUnitario,
        descuento: item.descuento,
        promocion: item.promocion?.nombre ?? null,
        devuelto: (devuelto.get(item.id)?.cantidad ?? aDecimal(0)).toString(),
      })),
      devoluciones,
    };
  });
}

/**
 * Registra una devolución: saca el efectivo del cajón, devuelve los productos al inventario (o
 * a mermas), ajusta los puntos y lo deja en la auditoría.
 * @param {DatosSesion} sesion
 * @param {{ pedidoId: string, cajaId: string, claveIdempotencia: string, motivo: string,
 *   esCambio: boolean, items: { itemId: string, cantidad: string, danado: boolean }[],
 *   supervisorId?: string, pin?: string }} datos
 * @returns {Promise<{ devolucion: any, repetida: boolean }>}
 * @throws {AppError} 404 VENTA_NO_ENCONTRADA o PRODUCTO_NO_ES_DE_LA_VENTA; 409 CAJA_CERRADA,
 *   VENTA_NO_COBRADA, VENTA_CON_FACTURA, PLAZO_VENCIDO o TODO_DEVUELTO; 422
 *   CANTIDAD_INVALIDA, MAS_DE_LO_VENDIDO, EFECTIVO_INSUFICIENTE o los del PIN; 403
 *   CAJA_DE_OTRA_PERSONA.
 */
export async function devolver(sesion, datos) {
  const { pedidoId, cajaId, claveIdempotencia, motivo, esCambio, items } = datos;

  // Los errores del PIN se devuelven en vez de lanzarse dentro de la transacción: así se guarda
  // el intento fallido (lanzar dentro desharía ese cambio).
  const resultado = await conNegocio(sesion.tenantId, async (tx) => {
    // 1. Si esta devolución ya llegó (la caja reintentó), se responde la misma: el dinero no
    //    sale dos veces.
    const yaHecha = await tx.devolucion.findUnique({
      where: { tenantId_claveIdempotencia: { tenantId: sesion.tenantId, claveIdempotencia } },
      select: { id: true },
    });
    if (yaHecha) return { devolucion: await cargarDevolucion(tx, yaHecha.id), repetida: true };

    // 2. El turno abierto de esta caja, que esta persona puede usar. Se bloquea, como en los
    //    retiros: dos salidas de efectivo a la vez no sacan más del que hay.
    const turno = await buscarTurnoAbierto(tx, sesion, cajaId);
    if (!turno) {
      throw new AppError(409, 'CAJA_CERRADA', 'Abre la caja antes de devolver dinero');
    }
    exigirQuePuedaUsarElTurno(sesion, turno);
    await tx.$queryRaw`SELECT 1 FROM turnos_caja WHERE id = ${turno.id}::uuid FOR UPDATE`;

    // 3. La venta, también bloqueada: dos devoluciones a la vez no devuelven más de lo vendido.
    await tx.$queryRaw`SELECT 1 FROM pedidos WHERE id = ${pedidoId}::uuid FOR UPDATE`;
    const venta = await tx.pedido.findUnique({ where: { id: pedidoId }, select: CAMPOS_VENTA });
    if (!venta) throw errorVentaNoEncontrada();
    const devuelto = await devueltoPorLinea(tx, pedidoId);
    const problema = porQueNoSePuedeDevolver(venta, devuelto, new Date());
    if (problema) throw problema;

    // 4. Cada producto: que sea de la venta, sin pasarse de lo vendido, y lo que vale.
    const lineas = items.map((pedido) => lineaDevuelta(venta, devuelto, pedido));
    const valor = sumar(lineas.map((linea) => linea.valor));
    if (!valor.greaterThan(0)) {
      throw new AppError(422, 'SIN_VALOR', 'Lo que eligió no tiene valor para devolver');
    }

    // 5. Cuánto sale en efectivo y cuántos puntos le corresponden.
    const devueltoAntes = sumar([...devuelto.values()].map((linea) => linea.valor));
    const reparto = repartoDeLaDevolucion(
      {
        total: venta.total,
        pagadoConPuntos: pagadoConPuntos(venta),
        ...(await puntosDe(tx, venta.id)),
      },
      devueltoAntes,
      valor,
    );

    // 6. Que haya ese efectivo en el cajón.
    const { efectivoEsperado } = await calcularResumen(tx, turno);
    if (reparto.efectivo.greaterThan(efectivoEsperado)) {
      throw new AppError(
        422,
        'EFECTIVO_INSUFICIENTE',
        `En ${turno.caja?.nombre ?? 'la caja'} debe haber ${formatearPesos(efectivoEsperado)} ` +
          `en efectivo: no alcanza para devolver ${formatearPesos(reparto.efectivo)}`,
      );
    }

    // 7. Quién autoriza: quien está en la caja, si puede; si no, el elegido con su PIN.
    const quien = await quienAutoriza(tx, sesion, datos);
    if ('error' in quien) return quien;

    // 8. Guardarla con su número y los datos del negocio para el comprobante.
    const { numero, encabezado } = await numeroYEncabezado(tx, sesion.tenantId);
    const { id } = await tx.devolucion.create({
      data: {
        tenantId: sesion.tenantId,
        numero,
        pedidoId,
        turnoId: turno.id,
        valor,
        efectivo: reparto.efectivo,
        puntosDevueltos: reparto.puntosDevueltos,
        puntosQuitados: reparto.puntosQuitados,
        motivo,
        esCambio,
        hechaPorId: sesion.usuarioId,
        autorizadaPorId: quien.usuario.id,
        encabezado,
        claveIdempotencia,
        items: {
          create: lineas.map((linea) => ({
            tenantId: sesion.tenantId,
            itemPedidoId: linea.itemId,
            productoId: linea.productoId,
            cantidad: linea.cantidad,
            valor: linea.valor,
            danado: linea.danado,
          })),
        },
      },
      select: { id: true },
    });

    // 9. El inventario y los puntos.
    await moverInventario(tx, sesion, { pedidoId, numero, lineas });
    if (venta.clienteId) {
      await ajustarPuntosPorDevolucion(tx, sesion, {
        clienteId: venta.clienteId,
        pedidoId,
        devueltos: reparto.puntosDevueltos,
        quitados: reparto.puntosQuitados,
      });
    }

    // 10. Auditoría. Si autorizó otra persona (un cajero que pidió el PIN), queda quién fue.
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.DEVOLVER_PRODUCTOS,
      entidad: 'devoluciones',
      entidadId: id,
      detalle: {
        numero,
        recibo: venta.recibo?.numero ?? null,
        motivo,
        esCambio,
        valor: valor.toFixed(2),
        efectivo: reparto.efectivo.toFixed(2),
        productos: lineas.map((linea) => ({
          nombre: linea.nombre,
          cantidad: linea.cantidad,
          valor: linea.valor.toFixed(2),
          ...(linea.danado ? { danado: true } : {}),
        })),
        ...(quien.usuario.id !== sesion.usuarioId ? { autorizadoPor: quien.usuario } : {}),
      },
    });

    return { devolucion: await cargarDevolucion(tx, id), repetida: false };
  });

  if ('error' in resultado) throw resultado.error;
  return resultado;
}

/**
 * Una devolución con todo lo de su comprobante (para reimprimirlo).
 * @param {DatosSesion} sesion
 * @param {string} id
 * @throws {AppError} 404 DEVOLUCION_NO_ENCONTRADA.
 */
export function obtenerDevolucion(sesion, id) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const existe = await tx.devolucion.findUnique({ where: { id }, select: { id: true } });
    if (!existe) {
      throw new AppError(404, 'DEVOLUCION_NO_ENCONTRADA', 'La devolución no existe');
    }
    return cargarDevolucion(tx, id);
  });
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * @param {TransaccionPrisma} tx
 * @param {string} id
 */
function cargarDevolucion(tx, id) {
  return tx.devolucion.findUniqueOrThrow({ where: { id }, select: CAMPOS_DEVOLUCION });
}

/**
 * Lo que ya se devolvió de cada línea de una venta: cantidad y valor.
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 * @returns {Promise<Map<string, { cantidad: ValorDecimal, valor: ValorDecimal }>>}
 */
async function devueltoPorLinea(tx, pedidoId) {
  const grupos = await tx.itemDevolucion.groupBy({
    by: ['itemPedidoId'],
    where: { devolucion: { pedidoId } },
    _sum: { cantidad: true, valor: true },
  });
  return new Map(
    grupos.map((grupo) => [
      grupo.itemPedidoId,
      { cantidad: aDecimal(grupo._sum.cantidad ?? 0), valor: aDecimal(grupo._sum.valor ?? 0) },
    ]),
  );
}

/**
 * Por qué no se puede devolver nada de una venta; null si se puede.
 * @param {{ estado: string, cerradoEn: Date | null, recibo: { numero: number } | null,
 *   items: { id: string, cantidad: import('@prisma/client').Prisma.Decimal }[] }} venta
 * @param {Map<string, { cantidad: ValorDecimal }>} devuelto
 * @param {Date} ahora
 * @returns {AppError | null}
 */
function porQueNoSePuedeDevolver(venta, devuelto, ahora) {
  if (venta.estado !== 'pagado' || !venta.cerradoEn) {
    return new AppError(
      409,
      'VENTA_NO_COBRADA',
      venta.estado === 'anulado' ? 'Esta venta está anulada' : 'Esta venta no se ha cobrado',
    );
  }
  // Con factura electrónica, la devolución se hace con una nota crédito (llega con Factus).
  if (!venta.recibo) {
    return new AppError(
      409,
      'VENTA_CON_FACTURA',
      'Las ventas con factura electrónica se devuelven con nota crédito: llegará pronto',
    );
  }
  if (ahora > fechaLimiteParaDevolver(venta.cerradoEn)) {
    return new AppError(
      409,
      'PLAZO_VENCIDO',
      `Pasaron más de ${DIAS_PARA_DEVOLVER} días desde la compra: ya no se puede devolver`,
    );
  }
  const quedaAlgo = venta.items.some((item) =>
    item.cantidad.greaterThan(devuelto.get(item.id)?.cantidad ?? 0),
  );
  if (!quedaAlgo) {
    return new AppError(409, 'TODO_DEVUELTO', 'Ya se devolvió todo lo de esta venta');
  }
  return null;
}

/**
 * Revisa un producto que se devuelve y calcula lo que vale.
 * @param {any} venta La venta (CAMPOS_VENTA).
 * @param {Map<string, { cantidad: ValorDecimal }>} devuelto
 * @param {{ itemId: string, cantidad: string, danado: boolean }} pedido
 * @throws {AppError} 404 PRODUCTO_NO_ES_DE_LA_VENTA; 422 CANTIDAD_INVALIDA o MAS_DE_LO_VENDIDO.
 */
function lineaDevuelta(venta, devuelto, { itemId, cantidad, danado }) {
  const item = venta.items.find((/** @type {any} */ linea) => linea.id === itemId);
  if (!item) {
    throw new AppError(404, 'PRODUCTO_NO_ES_DE_LA_VENTA', 'Ese producto no es de esta venta');
  }
  const nombre = item.producto.nombre;
  if (item.producto.unidad === 'unidad' && !aDecimal(cantidad).isInteger()) {
    throw new AppError(
      422,
      'CANTIDAD_INVALIDA',
      `"${nombre}" se vende por unidades: la cantidad no lleva decimales`,
    );
  }
  const antes = devuelto.get(itemId)?.cantidad ?? aDecimal(0);
  const disponible = aDecimal(item.cantidad).minus(antes);
  if (aDecimal(cantidad).greaterThan(disponible)) {
    throw new AppError(
      422,
      'MAS_DE_LO_VENDIDO',
      disponible.isZero()
        ? `"${nombre}" ya se devolvió completo`
        : `De "${nombre}" solo se pueden devolver ${disponible.toString()}`,
    );
  }
  return {
    itemId,
    productoId: item.productoId,
    nombre,
    cantidad,
    danado,
    valor: valorDeLoDevuelto(item, antes, cantidad),
  };
}

/**
 * Pesos que el cliente pagó con puntos en la venta.
 * @param {{ pagos: { metodo: string, monto: import('@prisma/client').Prisma.Decimal }[] }} venta
 */
function pagadoConPuntos(venta) {
  return sumar(venta.pagos.filter((pago) => pago.metodo === 'puntos').map((pago) => pago.monto));
}

/**
 * Puntos que el cliente usó para pagar la venta y los que ganó con ella.
 * @param {TransaccionPrisma} tx
 * @param {string} pedidoId
 * @returns {Promise<{ puntosUsados: number, puntosGanados: number }>}
 */
async function puntosDe(tx, pedidoId) {
  const grupos = await tx.movimientoPuntos.groupBy({
    by: ['tipo'],
    where: { pedidoId, tipo: { in: ['usados', 'ganados'] } },
    _sum: { puntos: true },
  });
  const delTipo = (/** @type {string} */ tipo) =>
    grupos.find((grupo) => grupo.tipo === tipo)?._sum.puntos ?? 0;
  // Los usados se guardan en negativo (restaron).
  return { puntosUsados: -delTipo('usados'), puntosGanados: delTipo('ganados') };
}

/**
 * Da el siguiente número de devolución y los datos del negocio para el comprobante. Una sola
 * instrucción incrementa y devuelve el número: dos cajas nunca repiten número.
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 */
async function numeroYEncabezado(tx, tenantId) {
  /** @type {{ ultima_devolucion: number }[]} */
  const [{ ultima_devolucion: numero }] = await tx.$queryRaw`
    UPDATE tenants SET ultima_devolucion = ultima_devolucion + 1
    WHERE id = ${tenantId}::uuid
    RETURNING ultima_devolucion`;
  const encabezado = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { nombre: true, nit: true, ciudad: true, direccion: true, telefono: true },
  });
  return { numero, encabezado };
}

/**
 * Devuelve al inventario lo devuelto. Lo que llegó dañado entra y sale como merma: así el
 * kardex cuenta lo que pasó y la merma queda en su reporte. Solo se mueve lo que la venta
 * descontó (los productos que controlaban inventario al venderse).
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {{ pedidoId: string, numero: number,
 *   lineas: { productoId: string, cantidad: string, danado: boolean }[] }} datos
 */
async function moverInventario(tx, sesion, { pedidoId, numero, lineas }) {
  const descontados = new Set(
    (
      await tx.movimientoInventario.findMany({
        where: { pedidoId, tipo: 'venta' },
        select: { productoId: true },
      })
    ).map((movimiento) => movimiento.productoId),
  );
  const comprobante = `Devolución No. ${String(numero).padStart(6, '0')}`;

  for (const linea of lineas) {
    if (!descontados.has(linea.productoId)) continue;
    const base = {
      tenantId: sesion.tenantId,
      productoId: linea.productoId,
      usuarioId: sesion.usuarioId,
    };
    await moverStock(tx, {
      ...base,
      pedidoId,
      tipo: 'ajuste',
      cantidad: aDecimal(linea.cantidad),
      motivo: comprobante,
    });
    if (linea.danado) {
      await moverStock(tx, {
        ...base,
        tipo: 'merma',
        cantidad: aDecimal(linea.cantidad).negated(),
        causaMerma: 'danado',
        motivo: `${comprobante}: llegó dañado`,
      });
    }
  }
}

function errorVentaNoEncontrada() {
  return new AppError(404, 'VENTA_NO_ENCONTRADA', 'La venta no existe');
}
