// @ts-check
// Fiado (SuperZenda): venderle a un cliente para que pague después.
// - La gerencia le da a cada cliente un cupo: hasta cuánto se le puede fiar. Sin cupo no se fía.
// - En la caja, "fiado" es un método de pago: la venta (o una parte) queda en su cuenta. Si
//   pasa del cupo, se rechaza y se dice cuánto le queda.
// - El cliente abona en una caja abierta: el efectivo entra a ese cajón y cuenta en el arqueo.
// - Si se anula una venta fiada, se le descuenta de lo que debe.
// Cada cambio queda en movimientos_fiado con lo que quedó debiendo (el estado de cuenta), y los
// abonos y cambios de cupo, en la auditoría.
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { aDecimal, formatearPesos } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { conNegocio } from '../../lib/negocio.js';
import { buscarTurnoAbierto, exigirQuePuedaUsarElTurno } from '../caja/turnoAbierto.js';
import { exigirQueTengaModulo } from '../negocios/modulosDelNegocio.js';
import { errorNoDisponibleEnElNicho, tipoDelNegocio } from '../negocios/nichoDelNegocio.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */

/** Movimientos que trae el estado de cuenta, del más reciente al más antiguo. */
const MAXIMO_MOVIMIENTOS = 200;

/** Lo que se muestra de un cliente en el fiado. */
const DATOS_DEL_CLIENTE = /** @type {const} */ ({
  id: true,
  nombre: true,
  tipoDocumento: true,
  numeroDocumento: true,
  telefono: true,
  cupoFiado: true,
  saldoFiado: true,
});

// ───────────────────────────── En la caja ─────────────────────────────

/**
 * Carga a la cuenta del cliente lo que se pagó con fiado en una venta. Corre dentro del cobro.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {{ clienteId?: string, pedidoId: string, monto: import('../../lib/dinero.js').ValorNumerico }} datos
 * @throws {AppError} 403 NO_DISPONIBLE_EN_ESTE_NEGOCIO o MODULO_NO_INCLUIDO; 422
 *   CLIENTE_REQUERIDO, SIN_CUPO_DE_FIADO o CUPO_EXCEDIDO; 404 CLIENTE_NO_ENCONTRADO.
 */
export async function cargarVentaFiada(tx, sesion, { clienteId, pedidoId, monto }) {
  // 1. El fiado es de SuperZenda y va con el módulo de clientes del plan.
  const tipo = await tipoDelNegocio(tx, sesion.tenantId);
  if (tipo !== 'supermercado') throw errorNoDisponibleEnElNicho(tipo, 'El fiado');
  await exigirQueTengaModulo(tx, sesion.tenantId, 'clientes');
  if (!clienteId) {
    throw new AppError(422, 'CLIENTE_REQUERIDO', 'Para fiar, elige a quién se le fía');
  }

  // 2. Que tenga cupo y que la venta quepa en lo que le queda.
  const cliente = await bloquearCliente(tx, clienteId);
  if (cliente.cupoFiado === null) {
    throw new AppError(422, 'SIN_CUPO_DE_FIADO', `A ${cliente.nombre} no se le fía: no tiene cupo`);
  }
  const saldoNuevo = cliente.saldoFiado.plus(aDecimal(monto));
  if (saldoNuevo.greaterThan(cliente.cupoFiado)) {
    const disponible = disponibleDe(cliente);
    throw new AppError(
      422,
      'CUPO_EXCEDIDO',
      `A ${cliente.nombre} le quedan ${formatearPesos(disponible)} de cupo: no alcanza para fiar ${formatearPesos(monto)}`,
    );
  }

  // 3. Sube lo que debe.
  await moverCuenta(tx, sesion, cliente, {
    tipo: 'venta',
    monto: aDecimal(monto),
    saldo: saldoNuevo,
    pedidoId,
  });
}

/**
 * Si una venta anulada se había fiado, se le descuenta al cliente. Corre dentro de la anulación.
 * Si ya había abonado más de lo que queda, su deuda llega a cero (no queda saldo a favor).
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {string} pedidoId
 */
export async function devolverVentaFiada(tx, sesion, pedidoId) {
  const venta = await tx.movimientoFiado.findFirst({
    where: { pedidoId, tipo: 'venta' },
    select: { clienteId: true, monto: true },
  });
  if (!venta) return;
  const cliente = await bloquearCliente(tx, venta.clienteId);
  const descuento = aDecimal(venta.monto).greaterThan(cliente.saldoFiado)
    ? cliente.saldoFiado
    : aDecimal(venta.monto);
  await moverCuenta(tx, sesion, cliente, {
    tipo: 'anulacion',
    monto: descuento.negated(),
    saldo: cliente.saldoFiado.minus(descuento),
    pedidoId,
  });
}

/**
 * Recibe un abono del cliente en la caja de este equipo (debe estar abierta). El efectivo
 * entra a ese cajón: suma en lo que debe haber al cerrar.
 * @param {DatosSesion} sesion
 * @param {string} clienteId
 * @param {{ cajaId: string, monto: string, metodo: 'efectivo' | 'tarjeta' | 'transferencia' | 'otro', nota?: string }} datos
 * @throws {AppError} 409 CAJA_CERRADA o SIN_DEUDA; 422 ABONO_MAYOR_AL_SALDO; 404
 *   CLIENTE_NO_ENCONTRADO; 403 CAJA_DE_OTRA_PERSONA.
 */
export function registrarAbono(sesion, clienteId, { cajaId, monto, metodo, nota }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. La caja de este equipo debe estar abierta, y si es un cajero, por él.
    const turno = await buscarTurnoAbierto(tx, sesion, cajaId);
    if (!turno) throw new AppError(409, 'CAJA_CERRADA', 'Abre la caja para recibir el abono');
    exigirQuePuedaUsarElTurno(sesion, turno);

    // 2. Que deba algo y que el abono no pase de lo que debe.
    const cliente = await bloquearCliente(tx, clienteId);
    if (cliente.saldoFiado.isZero()) {
      throw new AppError(409, 'SIN_DEUDA', `${cliente.nombre} no debe nada`);
    }
    const valor = aDecimal(monto);
    if (valor.greaterThan(cliente.saldoFiado)) {
      throw new AppError(
        422,
        'ABONO_MAYOR_AL_SALDO',
        `${cliente.nombre} debe ${formatearPesos(cliente.saldoFiado)}: no se puede abonar más`,
      );
    }

    // 3. Baja lo que debe, en el turno de esta caja.
    const saldoNuevo = cliente.saldoFiado.minus(valor);
    const movimiento = await moverCuenta(tx, sesion, cliente, {
      tipo: 'abono',
      monto: valor.negated(),
      saldo: saldoNuevo,
      metodo,
      turnoId: turno.id,
      nota,
    });

    // 4. Queda en la auditoría: es plata que entra a la caja.
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.RECIBIR_ABONO,
      entidad: 'clientes',
      entidadId: cliente.id,
      detalle: {
        cliente: cliente.nombre,
        caja: turno.caja ? { id: turno.caja.id, nombre: turno.caja.nombre } : null,
        monto: valor.toFixed(2),
        metodo,
        saldoAnterior: cliente.saldoFiado.toFixed(2),
        saldoNuevo: saldoNuevo.toFixed(2),
      },
    });

    return { cliente: presentar({ ...cliente, saldoFiado: saldoNuevo }), movimiento };
  });
}

// ───────────────────────────── Para la gerencia ─────────────────────────────

/**
 * Los clientes con cupo de fiado o que deben algo, del que más debe al que menos, con cuándo
 * abonaron por última vez; y el total por cobrar.
 * @param {DatosSesion} sesion
 */
export function listarCuentas(sesion) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const clientes = await tx.cliente.findMany({
      where: { OR: [{ cupoFiado: { not: null } }, { saldoFiado: { gt: 0 } }] },
      select: DATOS_DEL_CLIENTE,
      orderBy: [{ saldoFiado: 'desc' }, { nombre: 'asc' }],
    });
    const ultimos = await tx.movimientoFiado.groupBy({
      by: ['clienteId'],
      where: { tipo: 'abono', clienteId: { in: clientes.map((cliente) => cliente.id) } },
      _max: { creadoEn: true },
    });
    const ultimoAbono = new Map(ultimos.map((fila) => [fila.clienteId, fila._max.creadoEn]));
    const porCobrar = clientes.reduce(
      (total, cliente) => total.plus(cliente.saldoFiado),
      aDecimal(0),
    );
    return {
      porCobrar: porCobrar.toFixed(2),
      conDeuda: clientes.filter((cliente) => !cliente.saldoFiado.isZero()).length,
      clientes: clientes.map((cliente) => ({
        ...presentar(cliente),
        ultimoAbonoEn: ultimoAbono.get(cliente.id) ?? null,
      })),
    };
  });
}

/**
 * El estado de cuenta de un cliente: su cupo, lo que debe y sus movimientos, del más reciente
 * al más antiguo (con la venta y quién lo registró).
 * @param {DatosSesion} sesion
 * @param {string} clienteId
 * @throws {AppError} 404 CLIENTE_NO_ENCONTRADO.
 */
export function estadoDeCuenta(sesion, clienteId) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const cliente = await tx.cliente.findUnique({
      where: { id: clienteId },
      select: DATOS_DEL_CLIENTE,
    });
    if (!cliente) throw errorClienteNoEncontrado();
    const movimientos = await tx.movimientoFiado.findMany({
      where: { clienteId },
      orderBy: { creadoEn: 'desc' },
      take: MAXIMO_MOVIMIENTOS,
      select: {
        id: true,
        tipo: true,
        monto: true,
        saldo: true,
        metodo: true,
        nota: true,
        creadoEn: true,
        pedido: { select: { id: true, numero: true, total: true } },
        usuario: { select: { id: true, nombre: true } },
      },
    });
    return { cliente: presentar(cliente), movimientos };
  });
}

/**
 * Cambia hasta cuánto se le fía a un cliente (null = ya no se le fía). Bajarlo por debajo de lo
 * que debe no le cobra nada: solo no se le fía más hasta que abone.
 * @param {DatosSesion} sesion
 * @param {string} clienteId
 * @param {{ cupo: string | null }} datos
 * @throws {AppError} 404 CLIENTE_NO_ENCONTRADO.
 */
export function cambiarCupo(sesion, clienteId, { cupo }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const cliente = await bloquearCliente(tx, clienteId);
    const actualizado = await tx.cliente.update({
      where: { id: clienteId },
      data: { cupoFiado: cupo },
      select: DATOS_DEL_CLIENTE,
    });
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.CAMBIAR_CUPO_FIADO,
      entidad: 'clientes',
      entidadId: clienteId,
      detalle: {
        cliente: cliente.nombre,
        cupoAnterior: cliente.cupoFiado?.toFixed(2) ?? null,
        cupoNuevo: actualizado.cupoFiado?.toFixed(2) ?? null,
        saldo: cliente.saldoFiado.toFixed(2),
      },
    });
    return presentar(actualizado);
  });
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * Lee un cliente bloqueando su fila: dos ventas o abonos al mismo tiempo no deben dejar mal
 * lo que debe.
 * @param {TransaccionPrisma} tx
 * @param {string} clienteId
 */
async function bloquearCliente(tx, clienteId) {
  await tx.$queryRaw`SELECT id FROM clientes WHERE id = ${clienteId}::uuid FOR UPDATE`;
  const cliente = await tx.cliente.findUnique({
    where: { id: clienteId },
    select: DATOS_DEL_CLIENTE,
  });
  if (!cliente) throw errorClienteNoEncontrado();
  return cliente;
}

/**
 * Guarda un movimiento de la cuenta y deja al día lo que debe el cliente.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {{ id: string }} cliente
 * @param {{ tipo: 'venta' | 'abono' | 'anulacion', monto: any, saldo: any, pedidoId?: string,
 *   metodo?: 'efectivo' | 'tarjeta' | 'transferencia' | 'otro', turnoId?: string, nota?: string }} movimiento
 */
async function moverCuenta(tx, sesion, cliente, movimiento) {
  await tx.cliente.update({ where: { id: cliente.id }, data: { saldoFiado: movimiento.saldo } });
  return tx.movimientoFiado.create({
    data: {
      tenantId: sesion.tenantId,
      clienteId: cliente.id,
      usuarioId: sesion.usuarioId,
      ...movimiento,
    },
  });
}

/**
 * Lo que le queda de cupo: cupo − lo que debe (nunca negativo). Null si no se le fía.
 * @param {{ cupoFiado: import('@prisma/client').Prisma.Decimal | null, saldoFiado: import('@prisma/client').Prisma.Decimal }} cliente
 */
function disponibleDe(cliente) {
  if (cliente.cupoFiado === null) return null;
  const disponible = cliente.cupoFiado.minus(cliente.saldoFiado);
  return disponible.isNegative() ? aDecimal(0) : disponible;
}

/**
 * Un cliente con su cupo, lo que debe y lo que le queda, en pesos con centavos ("30000.00").
 * @param {any} cliente
 */
function presentar(cliente) {
  return {
    ...cliente,
    cupoFiado: cliente.cupoFiado?.toFixed(2) ?? null,
    saldoFiado: cliente.saldoFiado.toFixed(2),
    disponible: disponibleDe(cliente)?.toFixed(2) ?? null,
  };
}

/** Error de un cliente que no existe en el negocio. */
function errorClienteNoEncontrado() {
  return new AppError(404, 'CLIENTE_NO_ENCONTRADO', 'El cliente no existe');
}
