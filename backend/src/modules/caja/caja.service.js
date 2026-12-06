// @ts-check
// Lógica de la caja: apertura de turno, resumen de lo vendido, retiros y egresos, y cierre con
// arqueo.
//
// Cuántas cajas hay (ver turnoAbierto.js):
// - Un restaurante tiene una sola caja: un solo turno abierto a la vez, sin caja.
// - Un supermercado tiene varias cajas físicas: un turno abierto por caja, y una persona no
//   tiene dos cajas abiertas a la vez. Lo garantizan índices parciales en la base (migración
//   varias_cajas).
//
// Arqueo: al cerrar, el cajero cuenta el efectivo. El sistema calcula cuánto debería haber
// (monto inicial + pagos en efectivo − retiros − egresos) y guarda la diferencia:
//   diferencia > 0 → sobrante;  diferencia < 0 → faltante.
//
// Retiros y egresos: sacar efectivo del cajón para guardarlo, o pagar algo con él (en los
// restaurantes se le dice "gasto": el hielo, el gas). Abrir el cajón sin vender también queda
// registrado, y todo queda en la auditoría. Quién lo autoriza:
// - Supermercado: si lo hace un cajero, un supervisor con su PIN.
// - Restaurante: quien está en la caja, sin PIN. En un restaurante pequeño el dueño casi nunca
//   está cuando hay que pagar algo del cajón; por eso no se frena, pero queda con su nombre en el
//   cierre de caja y en la auditoría.
//
// Propinas: se pagan junto con la cuenta, así que los pagos las incluyen y la propina en
// efectivo queda en el cajón. El resumen las muestra aparte de las ventas porque no son
// del negocio sino de los trabajadores (Ley 1935 de 2018).
import { Prisma } from '@prisma/client';
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { Decimal, aDecimal, formatearPesos } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { conNegocio } from '../../lib/negocio.js';
import { quienAutoriza } from '../autorizaciones/autorizaciones.service.js';
import { errorCajaNoEncontrada } from '../cajas/cajas.service.js';
import { errorNoDisponibleEnElNicho } from '../negocios/nichoDelNegocio.js';
import {
  INCLUIR_EN_TURNO,
  buscarTurnoAbierto,
  buscarTurnoDeLaPersona,
  cajaSegunElNegocio,
  exigirQuePuedaUsarElTurno,
} from './turnoAbierto.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {'efectivo' | 'tarjeta' | 'transferencia' | 'otro'} MetodoPago */
/** @typedef {import('./caja.schemas.js').TIPOS_MOVIMIENTO_CAJA[number]} TipoMovimientoCaja */

/** Métodos de pago, en el orden en que se muestran en el resumen. */
const METODOS_PAGO = /** @type {const} */ ([
  'efectivo',
  'tarjeta',
  'transferencia',
  'otro',
  'puntos',
]);

/** Lo que se muestra de cada retiro, egreso o apertura del cajón. */
const CAMPOS_MOVIMIENTO = /** @type {const} */ ({
  id: true,
  tipo: true,
  monto: true,
  motivo: true,
  creadoEn: true,
  hechoPor: { select: { id: true, nombre: true } },
  autorizadoPor: { select: { id: true, nombre: true } },
});

/** Acción de la auditoría de cada movimiento de la caja. */
const ACCION_DEL_MOVIMIENTO = Object.freeze({
  retiro: ACCIONES.RETIRO_DE_CAJA,
  egreso: ACCIONES.EGRESO_DE_CAJA,
  apertura_cajon: ACCIONES.ABRIR_CAJON,
});

/** Estados de un pedido que todavía no se ha cobrado ni anulado. */
const ESTADOS_PEDIDO_ABIERTO = /** @type {const} */ (['abierto', 'enviado_a_cocina']);

/**
 * @typedef {object} ResumenTurno
 * @property {Record<MetodoPago, string>} ventasPorMetodo Total cobrado con cada método de pago, propinas incluidas.
 * @property {string} totalCobrado Lo que entró del turno (ventas + propinas), sin lo pagado con
 *   puntos. No resta las devoluciones: es la suma de los pagos.
 * @property {string} totalVendido Lo vendido por el negocio (también con puntos), sin propinas y
 *   menos el valor de las devoluciones hechas en el turno: las ventas netas.
 * @property {string} propinas Propinas del turno, para repartir entre los trabajadores.
 * @property {string} retiros Efectivo que se sacó del cajón para guardarlo.
 * @property {string} egresos Efectivo con el que se pagó algo (gastos).
 * @property {number} aperturasDelCajon Veces que se abrió el cajón sin vender.
 * @property {{ cantidad: number, valor: string, efectivo: string }} devoluciones Productos que
 *   los clientes devolvieron en este turno (SuperZenda): cuántas, lo que valían y el efectivo que
 *   salió del cajón (el resto volvió en puntos).
 * @property {string} efectivoEsperado Monto inicial + pagos en efectivo − retiros − egresos −
 *   devoluciones en efectivo: lo que debería haber en caja.
 * @property {{ pagados: number, abiertos: number, anulados: number }} pedidos Cantidad de pedidos por estado.
 */

/**
 * Abre un turno de caja. En un supermercado, el de la caja elegida.
 * @param {DatosSesion} sesion
 * @param {{ montoInicial: string, cajaId?: string }} datos
 * @throws {AppError} 409 TURNO_YA_ABIERTO, YA_TIENES_UNA_CAJA_ABIERTA o CAJA_INACTIVA; 404
 *   CAJA_NO_ENCONTRADA; 422 CAJA_REQUERIDA.
 */
export async function abrirTurno(sesion, { montoInicial, cajaId }) {
  try {
    return await conNegocio(sesion.tenantId, async (tx) => {
      // 1. Revisar que se pueda abrir, para dar un mensaje claro.
      const caja = await cajaSegunElNegocio(tx, sesion.tenantId, cajaId);
      if (caja) {
        await exigirQueSePuedaAbrirLaCaja(tx, sesion, caja);
      } else {
        const abierto = await tx.turnoCaja.findFirst({ where: { cajaId: null, cerradoEn: null } });
        if (abierto) throw errorTurnoYaAbierto();
      }

      // 2. Crear el turno con el efectivo inicial.
      return tx.turnoCaja.create({
        data: {
          tenantId: sesion.tenantId,
          cajaId: caja,
          abiertoPorId: sesion.usuarioId,
          montoInicial,
        },
        include: INCLUIR_EN_TURNO,
      });
    });
  } catch (error) {
    // Si dos personas abren la caja al mismo tiempo, el índice único de la base frena a la segunda.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw errorTurnoYaAbierto();
    }
    throw error;
  }
}

/**
 * Devuelve el turno abierto con el resumen de lo vendido hasta el momento y sus retiros,
 * egresos y aperturas del cajón. En un supermercado, el de la caja elegida.
 * @param {DatosSesion} sesion
 * @param {{ cajaId?: string }} [consulta]
 * @throws {AppError} 404 si no hay turno abierto; 403 si es la caja de otro cajero.
 */
export function obtenerTurnoActual(sesion, { cajaId } = {}) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const turno = await buscarTurnoAbierto(tx, sesion, cajaId);
    if (!turno) throw errorSinTurno();
    exigirQuePuedaUsarElTurno(sesion, turno);

    return {
      ...turno,
      resumen: await calcularResumen(tx, turno),
      movimientos: await listarMovimientos(tx, turno.id),
    };
  });
}

/**
 * Dice si la caja está abierta y quién la abrió, sin montos: lo pueden consultar todos los
 * roles (el mesero lo necesita para saber si puede tomar pedidos). En un supermercado, la caja
 * elegida.
 * @param {DatosSesion} sesion
 * @param {{ cajaId?: string }} [consulta]
 * @returns {Promise<{ abierta: boolean, turnoId: string | null, abiertoEn: Date | null,
 *   cajaId: string | null, abiertoPor: { id: string, nombre: string } | null }>}
 */
export function obtenerEstadoCaja(sesion, { cajaId } = {}) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const turno = await buscarTurnoAbierto(tx, sesion, cajaId);
    return {
      abierta: Boolean(turno),
      turnoId: turno?.id ?? null,
      abiertoEn: turno?.abiertoEn ?? null,
      cajaId: cajaId ?? null,
      abiertoPor: turno?.abiertoPor ?? null,
    };
  });
}

/**
 * Cierra el turno abierto (en un supermercado, el de la caja elegida) con el arqueo del
 * efectivo y lo registra en la auditoría.
 * @param {DatosSesion} sesion
 * @param {{ montoContado: string, cajaId?: string }} datos
 * @throws {AppError} 404 si no hay turno abierto; 403 si es la caja de otro cajero; 409 si
 *   quedan pedidos sin cobrar.
 */
export function cerrarTurno(sesion, { montoContado, cajaId }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Buscar el turno abierto y bloquearlo: así no entra un retiro mientras se cierra.
    const turno = await buscarTurnoAbierto(tx, sesion, cajaId);
    if (!turno) throw errorSinTurno();
    exigirQuePuedaUsarElTurno(sesion, turno);
    await bloquearTurno(tx, turno.id);

    // 2. No se cierra con pedidos pendientes: el arqueo quedaría incompleto.
    const resumen = await calcularResumen(tx, turno);
    if (resumen.pedidos.abiertos > 0) {
      throw new AppError(
        409,
        'PEDIDOS_ABIERTOS',
        `Hay ${resumen.pedidos.abiertos} pedido(s) sin cobrar o anular en este turno`,
      );
    }

    // 3. Arqueo: diferencia entre lo contado y lo esperado.
    const contado = aDecimal(montoContado);
    const diferencia = contado.minus(resumen.efectivoEsperado);

    // 4. Cerrar. La condición `cerradoEn: null` evita cerrar dos veces si llegan dos peticiones juntas.
    const cerrados = await tx.turnoCaja.updateMany({
      where: { id: turno.id, cerradoEn: null },
      data: { cerradoEn: new Date(), cerradoPorId: sesion.usuarioId, montoContado: contado },
    });
    if (cerrados.count !== 1) throw errorSinTurno();

    // 5. El cierre de caja es una acción sensible: queda en la auditoría.
    const arqueo = {
      efectivoEsperado: resumen.efectivoEsperado,
      montoContado: contado.toFixed(2),
      diferencia: diferencia.toFixed(2),
    };
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.CERRAR_CAJA,
      entidad: 'turnos_caja',
      entidadId: turno.id,
      detalle: {
        ...(turno.caja ? { caja: turno.caja } : {}),
        ...arqueo,
        ventasPorMetodo: resumen.ventasPorMetodo,
        retiros: resumen.retiros,
        egresos: resumen.egresos,
      },
    });

    const cerrado = await tx.turnoCaja.findUniqueOrThrow({
      where: { id: turno.id },
      include: INCLUIR_EN_TURNO,
    });
    return { ...cerrado, resumen, arqueo };
  });
}

/**
 * Registra un retiro, un egreso o la apertura del cajón en el turno abierto (en un
 * supermercado, el de la caja elegida) y lo deja en la auditoría.
 *
 * En un supermercado, si lo hace un cajero, lo autoriza un supervisor, un administrador o el
 * dueño con su PIN. En un restaurante lo registra quien está en la caja, sin PIN. Un retiro o un
 * egreso no puede ser mayor que el efectivo que debe haber en el cajón.
 *
 * @param {DatosSesion} sesion
 * @param {{ cajaId?: string, tipo: TipoMovimientoCaja, monto?: string, motivo?: string,
 *   supervisorId?: string, pin?: string }} datos
 * @throws {AppError} 409 CAJA_CERRADA; 403 CAJA_DE_OTRA_PERSONA o NO_DISPONIBLE_EN_ESTE_NEGOCIO;
 *   422 CAJA_REQUERIDA, EFECTIVO_INSUFICIENTE, PIN_REQUERIDO o PIN_INCORRECTO; 404
 *   AUTORIZADOR_NO_ENCONTRADO; 423 PIN_BLOQUEADO.
 */
export async function registrarMovimiento(sesion, datos) {
  const { cajaId, tipo, monto, motivo, supervisorId, pin } = datos;

  // Los errores del PIN se devuelven en vez de lanzarse dentro de la transacción: así se guarda
  // el intento fallido (lanzar dentro desharía ese cambio).
  const resultado = await conNegocio(sesion.tenantId, async (tx) => {
    // 1. El turno abierto de la caja, que esta persona puede usar. Se bloquea para que dos
    //    retiros al mismo tiempo no saquen más efectivo del que hay, ni se cierre en medio.
    const turno = await buscarTurnoAbierto(tx, sesion, cajaId);
    if (!turno) throw errorCajaCerrada();
    exigirQuePuedaUsarElTurno(sesion, turno);
    await bloquearTurno(tx, turno.id);

    // 2. No se saca más efectivo del que debe haber en el cajón.
    if (monto !== undefined) {
      const { efectivoEsperado } = await calcularResumen(tx, turno);
      if (aDecimal(monto).greaterThan(efectivoEsperado)) {
        throw new AppError(
          422,
          'EFECTIVO_INSUFICIENTE',
          `En ${turno.caja?.nombre ?? 'la caja'} debe haber ${formatearPesos(efectivoEsperado)} ` +
            'en efectivo: no se puede sacar más',
        );
      }
    }

    // 3. Quién autoriza. Supermercado (el turno tiene caja): quien está en la caja, si puede; si
    //    no, el elegido con su PIN. Restaurante: quien está en la caja, sin PIN.
    const quien = turno.caja
      ? await quienAutoriza(tx, sesion, { supervisorId, pin })
      : await quienEstaEnLaCaja(tx, sesion, supervisorId);
    if ('error' in quien) return quien;

    // 4. Guardarlo y dejarlo en la auditoría.
    const movimiento = await tx.movimientoCaja.create({
      data: {
        tenantId: sesion.tenantId,
        turnoId: turno.id,
        tipo,
        monto: monto ?? null,
        motivo: motivo || null,
        hechoPorId: sesion.usuarioId,
        autorizadoPorId: quien.usuario.id,
      },
      select: CAMPOS_MOVIMIENTO,
    });
    await registrarAuditoria(tx, sesion, {
      accion: ACCION_DEL_MOVIMIENTO[tipo],
      entidad: 'movimientos_caja',
      entidadId: movimiento.id,
      detalle: {
        caja: turno.caja,
        ...(monto !== undefined ? { monto: aDecimal(monto).toFixed(2) } : {}),
        ...(motivo ? { motivo } : {}),
        autorizadoPor: quien.usuario,
      },
    });
    return { movimiento };
  });

  if ('error' in resultado) throw resultado.error;
  return resultado.movimiento;
}

/**
 * Historial de turnos, del más reciente al más antiguo.
 * @param {DatosSesion} sesion
 */
export function listarTurnos(sesion) {
  return conNegocio(sesion.tenantId, (tx) =>
    tx.turnoCaja.findMany({
      orderBy: { abiertoEn: 'desc' },
      take: 50,
      include: {
        caja: { select: { id: true, nombre: true } },
        abiertoPor: { select: { id: true, nombre: true } },
        cerradoPor: { select: { id: true, nombre: true } },
      },
    }),
  );
}

/**
 * Un turno con su resumen, sus retiros, egresos y aperturas del cajón y, si ya cerró, su arqueo.
 * @param {DatosSesion} sesion
 * @param {string} id
 */
export function obtenerTurno(sesion, id) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const turno = await tx.turnoCaja.findUnique({ where: { id }, include: INCLUIR_EN_TURNO });
    if (!turno) throw new AppError(404, 'NO_ENCONTRADO', 'El turno no existe');

    const resumen = await calcularResumen(tx, turno);
    const arqueo = turno.montoContado
      ? {
          efectivoEsperado: resumen.efectivoEsperado,
          montoContado: turno.montoContado.toFixed(2),
          diferencia: turno.montoContado.minus(resumen.efectivoEsperado).toFixed(2),
        }
      : null;
    return { ...turno, resumen, arqueo, movimientos: await listarMovimientos(tx, turno.id) };
  });
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * En un restaurante, quien está en la caja registra el movimiento él mismo: no hay PIN de
 * autorización (es de las cajas de SuperZenda).
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {string | undefined} supervisorId
 * @returns {Promise<{ usuario: { id: string, nombre: string } }>}
 * @throws {AppError} 403 NO_DISPONIBLE_EN_ESTE_NEGOCIO si llega quien autoriza.
 */
async function quienEstaEnLaCaja(tx, sesion, supervisorId) {
  if (supervisorId !== undefined) {
    throw errorNoDisponibleEnElNicho('restaurante', 'Autorizar con PIN');
  }
  const usuario = await tx.usuario.findUniqueOrThrow({
    where: { id: sesion.usuarioId },
    select: { id: true, nombre: true },
  });
  return { usuario };
}

/**
 * Calcula lo vendido en un turno: pagos por método, total y efectivo esperado en caja.
 * Los pagos de pedidos anulados no cuentan. Las devoluciones también lo usan, para no sacar más
 * efectivo del que hay.
 * @param {TransaccionPrisma} tx
 * @param {{ id: string, montoInicial: Prisma.Decimal }} turno
 * @returns {Promise<ResumenTurno>}
 */
export async function calcularResumen(tx, turno) {
  // 1. Sumar los pagos del turno agrupados por método.
  const pagos = await tx.pago.groupBy({
    by: ['metodo'],
    where: { pedido: { turnoId: turno.id, estado: { not: 'anulado' } } },
    _sum: { monto: true },
  });

  /** @type {Record<MetodoPago, InstanceType<typeof Decimal>>} */
  const porMetodo = Object.fromEntries(METODOS_PAGO.map((metodo) => [metodo, new Decimal(0)]));
  for (const grupo of pagos) {
    porMetodo[grupo.metodo] = aDecimal(grupo._sum.monto ?? 0);
  }

  // 2. Sumar las propinas de los pedidos cobrados.
  const { _sum: propinasDelTurno } = await tx.pedido.aggregate({
    where: { turnoId: turno.id, estado: 'pagado' },
    _sum: { propina: true },
  });
  const propinas = aDecimal(propinasDelTurno.propina ?? 0);

  // 3. Contar los pedidos según su estado.
  const estados = await tx.pedido.groupBy({
    by: ['estado'],
    where: { turnoId: turno.id },
    _count: { _all: true },
  });
  const contar = (/** @type {string[]} */ buscados) =>
    estados
      .filter((grupo) => buscados.includes(grupo.estado))
      .reduce((total, grupo) => total + grupo._count._all, 0);

  // 4. Retiros, egresos y aperturas del cajón.
  const movimientos = await tx.movimientoCaja.groupBy({
    by: ['tipo'],
    where: { turnoId: turno.id },
    _sum: { monto: true },
    _count: { _all: true },
  });
  const delTipo = (/** @type {TipoMovimientoCaja} */ tipo) =>
    movimientos.find((grupo) => grupo.tipo === tipo);
  const retiros = aDecimal(delTipo('retiro')?._sum.monto ?? 0);
  const egresos = aDecimal(delTipo('egreso')?._sum.monto ?? 0);

  // 5. Devoluciones cuyo efectivo salió de este cajón (SuperZenda). La venta original sigue
  //    contando en el turno en que se cobró: la devolución es dinero que sale ahora.
  const { _sum: devuelto, _count: devoluciones } = await tx.devolucion.aggregate({
    where: { turnoId: turno.id },
    _sum: { valor: true, efectivo: true },
    _count: { _all: true },
  });
  const efectivoDevuelto = aDecimal(devuelto.efectivo ?? 0);

  // 6. Totales. Lo pagado con puntos se vendió pero no entró plata. Lo vendido es neto: resta lo
  //    que valían los productos devueltos en este turno (aunque se hayan vendido en otro), como
  //    las ventas netas de cualquier reporte. Las propinas en efectivo están en el cajón; lo
  //    retirado, lo pagado con el efectivo y lo devuelto a los clientes ya no.
  const ventasBrutas = Object.values(porMetodo)
    .reduce((total, monto) => total.plus(monto))
    .minus(propinas);
  const valorDevuelto = aDecimal(devuelto.valor ?? 0);
  const totalVendido = ventasBrutas.minus(valorDevuelto);
  const totalCobrado = ventasBrutas.plus(propinas).minus(porMetodo.puntos);
  const efectivoEsperado = aDecimal(turno.montoInicial)
    .plus(porMetodo.efectivo)
    .minus(retiros)
    .minus(egresos)
    .minus(efectivoDevuelto);

  return {
    ventasPorMetodo: /** @type {Record<MetodoPago, string>} */ (
      Object.fromEntries(METODOS_PAGO.map((metodo) => [metodo, porMetodo[metodo].toFixed(2)]))
    ),
    totalCobrado: totalCobrado.toFixed(2),
    totalVendido: totalVendido.toFixed(2),
    propinas: propinas.toFixed(2),
    retiros: retiros.toFixed(2),
    egresos: egresos.toFixed(2),
    aperturasDelCajon: delTipo('apertura_cajon')?._count._all ?? 0,
    devoluciones: {
      cantidad: devoluciones._all,
      valor: valorDevuelto.toFixed(2),
      efectivo: efectivoDevuelto.toFixed(2),
    },
    efectivoEsperado: efectivoEsperado.toFixed(2),
    pedidos: {
      pagados: contar(['pagado']),
      abiertos: contar([...ESTADOS_PEDIDO_ABIERTO]),
      anulados: contar(['anulado']),
    },
  };
}

/**
 * Retiros, egresos y aperturas del cajón de un turno, del más reciente al más antiguo.
 * @param {TransaccionPrisma} tx
 * @param {string} turnoId
 */
function listarMovimientos(tx, turnoId) {
  return tx.movimientoCaja.findMany({
    where: { turnoId },
    orderBy: { creadoEn: 'desc' },
    select: CAMPOS_MOVIMIENTO,
  });
}

/**
 * Bloquea la fila del turno hasta el final de la transacción.
 * @param {TransaccionPrisma} tx
 * @param {string} turnoId
 */
async function bloquearTurno(tx, turnoId) {
  await tx.$queryRaw`SELECT 1 FROM turnos_caja WHERE id = ${turnoId}::uuid FOR UPDATE`;
}

/**
 * Exige que la caja de un supermercado se pueda abrir: que exista, que esté activa, que no
 * esté abierta y que quien la abre no tenga otra abierta.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {string} cajaId
 * @throws {AppError} 404 CAJA_NO_ENCONTRADA; 409 CAJA_INACTIVA, TURNO_YA_ABIERTO o
 *   YA_TIENES_UNA_CAJA_ABIERTA.
 */
async function exigirQueSePuedaAbrirLaCaja(tx, sesion, cajaId) {
  const caja = await tx.caja.findUnique({ where: { id: cajaId } });
  if (!caja) throw errorCajaNoEncontrada();
  if (!caja.activa) {
    throw new AppError(409, 'CAJA_INACTIVA', `${caja.nombre} está desactivada`);
  }

  const abierto = await tx.turnoCaja.findFirst({
    where: { cajaId, cerradoEn: null },
    include: INCLUIR_EN_TURNO,
  });
  if (abierto) {
    throw new AppError(
      409,
      'TURNO_YA_ABIERTO',
      `${caja.nombre} ya está abierta: la abrió ${abierto.abiertoPor.nombre}`,
    );
  }

  const propio = await buscarTurnoDeLaPersona(tx, sesion);
  if (propio) {
    throw new AppError(
      409,
      'YA_TIENES_UNA_CAJA_ABIERTA',
      `Ya tienes abierta ${propio.caja?.nombre}: ciérrala antes de abrir otra`,
    );
  }
}

function errorTurnoYaAbierto() {
  return new AppError(409, 'TURNO_YA_ABIERTO', 'Ya hay un turno de caja abierto');
}

function errorCajaCerrada() {
  return new AppError(409, 'CAJA_CERRADA', 'Abre la caja antes de mover el efectivo');
}

function errorSinTurno() {
  return new AppError(404, 'SIN_TURNO_ABIERTO', 'No hay un turno de caja abierto');
}
