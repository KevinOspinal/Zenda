// @ts-check
// Las cifras del informe en Excel de SuperZenda (GET /reportes/excel), listas para las hojas.
//
// Sigue las mismas reglas que los reportes de la pantalla (ver reportes.service.js):
// - Una venta cuenta en el día en que se cobró; las devoluciones, en el día en que se hicieron.
// - Las ventas son netas: lo devuelto resta. Las anulaciones nunca suman.
// - Los productos y el margen salen de los mismos servicios que usa el tablero del dueño.
// - Cada cierre de caja se cuenta como en el resumen del turno (caja.service.js, calcularResumen).
//
// Las fechas salen en hora de Colombia "de pared" (como si fueran UTC): así el Excel muestra la
// hora en que pasó, sin importar la zona horaria del computador que lo abre.
//
// El informe de los restaurantes (datosDelRestaurante.js) reutiliza las ventas por día, los
// cierres de caja y las ayudas de fechas y pesos que se exportan aquí.
import { aDecimal, redondearMonto } from '../../../lib/dinero.js';
import { ZONA_HORARIA, diasEnRango, rangoDeDias, sumarDias } from '../../../lib/fechas.js';
import { ACCIONES } from '../../../lib/auditoria.js';
import { conNegocio } from '../../../lib/negocio.js';
import { tieneModulo } from '../../negocios/modulosDelNegocio.js';
import { obtenerMargen } from '../margen.service.js';
import { obtenerPromocionesDelPeriodo } from '../promocionesDelPeriodo.service.js';
import { obtenerVentasPorProducto } from '../reportes.service.js';

/** @typedef {import('../../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../../lib/dinero.js').ValorNumerico} ValorNumerico */
/** @typedef {{ desde: string, hasta: string }} Rango */

/** Colombia está en UTC−5 todo el año (no cambia la hora en verano). */
const DESFASE_COLOMBIA_MS = 5 * 60 * 60 * 1000;

/** Cómo se dice la causa de una merma. */
export const CAUSAS_MERMA = Object.freeze({
  vencido: 'Vencido',
  danado: 'Dañado',
  consumo_interno: 'Consumo interno',
  otro: 'Otro',
});

/**
 * Un momento como hora de pared de Colombia (para el Excel).
 * @param {Date} momento
 */
export function horaDeColombia(momento) {
  return new Date(momento.getTime() - DESFASE_COLOMBIA_MS);
}

/**
 * Un día AAAA-MM-DD como fecha del Excel.
 * @param {string} dia
 */
function fechaDelDia(dia) {
  return new Date(`${dia}T00:00:00Z`);
}

/**
 * Pesos con dos decimales como número para el Excel. Los totales en pesos del informe son
 * sumas de valores de NUMERIC(14,2): caben de sobra en un número de Excel sin perder centavos.
 * @param {ValorNumerico | null | undefined} valor
 */
export function pesos(valor) {
  return aDecimal(valor ?? 0).toNumber();
}

/**
 * Lo vendido de un producto, como lo dice la gente: "× 2" o "1,25 kg".
 * @param {ValorNumerico} cantidad
 * @param {string} unidad
 */
export function cantidadConUnidad(cantidad, unidad) {
  const numero = aDecimal(cantidad).toString().replace('.', ',');
  const sufijos = { kilogramo: 'kg', gramo: 'g', libra: 'lb', litro: 'L' };
  const sufijo = sufijos[/** @type {keyof typeof sufijos} */ (unidad)];
  return sufijo ? `${numero} ${sufijo}` : `× ${numero}`;
}

/**
 * Todo lo que va en el informe del periodo.
 * @param {DatosSesion} sesion
 * @param {Rango} rango
 */
export async function obtenerDatosDelInforme(sesion, rango) {
  // Los productos, el margen y las promociones, con los mismos servicios del tablero (cada uno en
  // su transacción).
  const [vendidos, margen, promociones] = await Promise.all([
    obtenerVentasPorProducto(sesion, rango),
    obtenerMargen(sesion, rango),
    obtenerPromocionesDelPeriodo(sesion, rango),
  ]);

  return conNegocio(sesion.tenantId, async (tx) => {
    const { inicio, fin } = rangoDeDias(rango.desde, rango.hasta);
    const [negocio, usuario] = await Promise.all([
      tx.tenant.findUniqueOrThrow({
        where: { id: sesion.tenantId },
        select: { nombre: true, nit: true, ciudad: true },
      }),
      tx.usuario.findUnique({ where: { id: sesion.usuarioId }, select: { nombre: true } }),
    ]);
    const filtro = { tenantId: sesion.tenantId, inicio, fin };
    // La hoja de promociones va si el plan las trae o si se usó alguna en el periodo.
    const conPromociones =
      promociones.promociones.length > 0 || (await tieneModulo(tx, sesion.tenantId, 'promociones'));

    return {
      negocio,
      generadoPor: usuario?.nombre ?? '',
      generadoEn: new Date(),
      rango,
      dias: await ventasPorDia(tx, filtro, rango),
      productos: await conCodigoYUnidad(tx, vendidos.productos),
      margen: {
        ...margen,
        productos: await conCodigoYUnidad(tx, margen.productos),
      },
      cierres: await cierresDeCaja(tx, filtro),
      movimientos: await devolucionesAnulacionesYMermas(tx, filtro),
      promociones: conPromociones ? promociones : null,
    };
  });
}

/**
 * @typedef {object} Filtro
 * @property {string} tenantId
 * @property {Date} inicio
 * @property {Date} fin
 */

/**
 * Cada día del rango (también los que no tuvieron ventas): ventas, propinas, lo cobrado con cada
 * medio de pago y lo devuelto. La base y el impuesto son de las ventas netas, como en el resumen.
 * @param {import('../../../lib/negocio.js').TransaccionPrisma} tx
 * @param {Filtro} filtro
 * @param {Rango} rango
 */
export async function ventasPorDia(tx, { tenantId, inicio, fin }, rango) {
  // 1. Las ventas cobradas de cada día.
  /** @type {{ fecha: string, ventas: number, brutas: ValorNumerico, base: ValorNumerico,
   *   impuestos: ValorNumerico, propinas: ValorNumerico }[]} */
  const ventas = await tx.$queryRaw`
    SELECT to_char(cerrado_en AT TIME ZONE ${ZONA_HORARIA}, 'YYYY-MM-DD') AS fecha,
           count(*)::int AS ventas, sum(total) AS brutas,
           sum(subtotal) AS base, sum(impuestos) AS impuestos, sum(propina) AS propinas
    FROM pedidos
    WHERE tenant_id = ${tenantId}::uuid AND estado = 'pagado'
      AND cerrado_en >= ${inicio} AND cerrado_en < ${fin}
    GROUP BY 1`;

  // 2. Lo cobrado con cada medio de pago (propinas incluidas: el cliente las paga con la cuenta).
  /** @type {{ fecha: string, metodo: string, total: ValorNumerico }[]} */
  const pagos = await tx.$queryRaw`
    SELECT to_char(pe.cerrado_en AT TIME ZONE ${ZONA_HORARIA}, 'YYYY-MM-DD') AS fecha,
           pa.metodo::text AS metodo, sum(pa.monto) AS total
    FROM pagos pa
    JOIN pedidos pe ON pe.id = pa.pedido_id
    WHERE pe.tenant_id = ${tenantId}::uuid AND pe.estado = 'pagado'
      AND pe.cerrado_en >= ${inicio} AND pe.cerrado_en < ${fin}
    GROUP BY 1, 2`;

  // 3. Lo devuelto cada día, con su base sin impuesto (la tasa de cada línea vendida).
  /** @type {{ fecha: string, valor: ValorNumerico, base: ValorNumerico }[]} */
  const devueltas = await tx.$queryRaw`
    SELECT to_char(de.creado_en AT TIME ZONE ${ZONA_HORARIA}, 'YYYY-MM-DD') AS fecha,
           sum(idv.valor) AS valor,
           sum(idv.valor / (1 + it.tasa_impuesto / 100)) AS base
    FROM devoluciones de
    JOIN items_devolucion idv ON idv.devolucion_id = de.id
    JOIN items_pedido it      ON it.id = idv.item_pedido_id
    WHERE de.tenant_id = ${tenantId}::uuid
      AND de.creado_en >= ${inicio} AND de.creado_en < ${fin}
    GROUP BY 1`;

  // 4. Un renglón por día del rango.
  return Array.from({ length: diasEnRango(rango.desde, rango.hasta) }, (_, indice) => {
    const dia = sumarDias(rango.desde, indice);
    const venta = ventas.find((fila) => fila.fecha === dia);
    const devuelta = devueltas.find((fila) => fila.fecha === dia);
    const devuelto = aDecimal(devuelta?.valor ?? 0);
    const baseDevuelta = redondearMonto(devuelta?.base ?? 0);
    const delMetodo = (/** @type {string} */ metodo) =>
      pesos(pagos.find((fila) => fila.fecha === dia && fila.metodo === metodo)?.total);
    return {
      fecha: fechaDelDia(dia),
      ventas: venta?.ventas ?? 0,
      brutas: pesos(venta?.brutas),
      devoluciones: devuelto.toNumber(),
      base: aDecimal(venta?.base ?? 0)
        .minus(baseDevuelta)
        .toNumber(),
      impuesto: aDecimal(venta?.impuestos ?? 0)
        .minus(devuelto.minus(baseDevuelta))
        .toNumber(),
      // Las propinas no son ventas del negocio: van aparte (el cliente las paga con la cuenta).
      propinas: pesos(venta?.propinas),
      pagos: {
        efectivo: delMetodo('efectivo'),
        tarjeta: delMetodo('tarjeta'),
        transferencia: delMetodo('transferencia'),
        otro: delMetodo('otro'),
        puntos: delMetodo('puntos'),
      },
    };
  });
}

/**
 * Agrega a cada producto su código (el primer código de barras o el PLU) y su unidad.
 * @template {{ productoId: string }} Fila
 * @param {import('../../../lib/negocio.js').TransaccionPrisma} tx
 * @param {Fila[]} filas
 * @returns {Promise<(Fila & { codigo: string, unidad: string })[]>}
 */
async function conCodigoYUnidad(tx, filas) {
  const productos = await tx.producto.findMany({
    where: { id: { in: filas.map((fila) => fila.productoId) } },
    select: {
      id: true,
      plu: true,
      unidad: true,
      codigos: { select: { codigo: true }, orderBy: { codigo: 'asc' }, take: 1 },
    },
  });
  const porId = new Map(productos.map((producto) => [producto.id, producto]));
  return filas.map((fila) => {
    const producto = porId.get(fila.productoId);
    const codigo = producto?.codigos[0]?.codigo ?? (producto?.plu ? `PLU ${producto.plu}` : '');
    return { ...fila, codigo, unidad: producto?.unidad ?? 'unidad' };
  });
}

/**
 * Los turnos que cerraron en el periodo, cada uno con su arqueo. Las cuentas son las del
 * resumen del turno (calcularResumen), hechas para todos los turnos a la vez.
 * @param {import('../../../lib/negocio.js').TransaccionPrisma} tx
 * @param {Filtro} filtro
 */
export async function cierresDeCaja(tx, { tenantId, inicio, fin }) {
  const turnos = await tx.turnoCaja.findMany({
    where: { cerradoEn: { gte: inicio, lt: fin } },
    orderBy: [{ cerradoEn: 'asc' }],
    select: {
      id: true,
      cerradoEn: true,
      montoInicial: true,
      montoContado: true,
      caja: { select: { nombre: true } },
      abiertoPor: { select: { nombre: true } },
    },
  });
  if (!turnos.length) return [];
  const ids = turnos.map((turno) => turno.id);

  // Lo cobrado (sin los pedidos anulados), las propinas, los retiros y egresos, y lo devuelto.
  /** @type {{ turnoId: string, metodo: string, total: ValorNumerico }[]} */
  const pagos = await tx.$queryRaw`
    SELECT pe.turno_id AS "turnoId", pa.metodo::text AS metodo, sum(pa.monto) AS total
    FROM pagos pa
    JOIN pedidos pe ON pe.id = pa.pedido_id
    WHERE pe.tenant_id = ${tenantId}::uuid AND pe.turno_id = ANY(${ids}::uuid[])
      AND pe.estado <> 'anulado'
    GROUP BY 1, 2`;
  /** @type {{ turnoId: string, propinas: ValorNumerico }[]} */
  const propinas = await tx.$queryRaw`
    SELECT turno_id AS "turnoId", sum(propina) AS propinas
    FROM pedidos
    WHERE tenant_id = ${tenantId}::uuid AND turno_id = ANY(${ids}::uuid[]) AND estado = 'pagado'
    GROUP BY 1`;
  /** @type {{ turnoId: string, total: ValorNumerico }[]} */
  const sacado = await tx.$queryRaw`
    SELECT turno_id AS "turnoId", sum(monto) AS total
    FROM movimientos_caja
    WHERE tenant_id = ${tenantId}::uuid AND turno_id = ANY(${ids}::uuid[])
      AND tipo IN ('retiro', 'egreso')
    GROUP BY 1`;
  /** @type {{ turnoId: string, valor: ValorNumerico, efectivo: ValorNumerico }[]} */
  const devueltas = await tx.$queryRaw`
    SELECT turno_id AS "turnoId", sum(valor) AS valor, sum(efectivo) AS efectivo
    FROM devoluciones
    WHERE tenant_id = ${tenantId}::uuid AND turno_id = ANY(${ids}::uuid[])
    GROUP BY 1`;

  return turnos.map((turno) => {
    const delTurno = pagos.filter((fila) => fila.turnoId === turno.id);
    const cobrado = delTurno.reduce((total, fila) => total.plus(aDecimal(fila.total)), aDecimal(0));
    const efectivo = delTurno.find((fila) => fila.metodo === 'efectivo')?.total;
    const propina = propinas.find((fila) => fila.turnoId === turno.id)?.propinas;
    const devuelta = devueltas.find((fila) => fila.turnoId === turno.id);
    return {
      cerradoEn: horaDeColombia(/** @type {Date} */ (turno.cerradoEn)),
      caja: turno.caja?.nombre ?? 'Caja',
      cajero: turno.abiertoPor.nombre,
      base: pesos(turno.montoInicial),
      // Lo vendido es neto, como "Vendido en el turno": sin propinas y menos lo devuelto.
      vendido: cobrado
        .minus(aDecimal(propina ?? 0))
        .minus(aDecimal(devuelta?.valor ?? 0))
        .toNumber(),
      efectivo: pesos(efectivo),
      retirosYEgresos: pesos(sacado.find((fila) => fila.turnoId === turno.id)?.total),
      devoluciones: pesos(devuelta?.efectivo),
      contado: pesos(turno.montoContado),
    };
  });
}

/**
 * Devoluciones (y cambios), anulaciones y mermas del periodo, de la más antigua a la más reciente.
 * Las anulaciones cuentan como en el resumen: por el día de la venta que se anuló.
 * @param {import('../../../lib/negocio.js').TransaccionPrisma} tx
 * @param {Filtro} filtro
 */
async function devolucionesAnulacionesYMermas(tx, { inicio, fin }) {
  const [devoluciones, anuladas, mermas] = await Promise.all([
    tx.devolucion.findMany({
      where: { creadoEn: { gte: inicio, lt: fin } },
      select: {
        numero: true,
        creadoEn: true,
        valor: true,
        motivo: true,
        esCambio: true,
        pedido: { select: { recibo: { select: { numero: true } } } },
        hechaPor: { select: { nombre: true } },
        autorizadaPor: { select: { nombre: true } },
        items: {
          select: { cantidad: true, producto: { select: { nombre: true, unidad: true } } },
        },
      },
    }),
    tx.pedido.findMany({
      where: { estado: 'anulado', cerradoEn: { gte: inicio, lt: fin } },
      select: {
        id: true,
        cerradoEn: true,
        total: true,
        recibo: { select: { numero: true } },
        _count: { select: { items: true } },
      },
    }),
    tx.movimientoInventario.findMany({
      where: { tipo: 'merma', fecha: { gte: inicio, lt: fin } },
      select: {
        fecha: true,
        cantidad: true,
        costoUnitario: true,
        motivo: true,
        causaMerma: true,
        producto: { select: { nombre: true, unidad: true } },
        usuario: { select: { nombre: true } },
      },
    }),
  ]);

  // Quién anuló, por qué y quién lo autorizó está en la auditoría.
  const registros = anuladas.length
    ? await tx.auditoria.findMany({
        where: { accion: ACCIONES.ANULAR_VENTA, entidadId: { in: anuladas.map((p) => p.id) } },
        select: {
          entidadId: true,
          fecha: true,
          detalle: true,
          usuario: { select: { nombre: true } },
        },
      })
    : [];

  const numero = (/** @type {number | undefined} */ n) => (n ? String(n).padStart(6, '0') : '');
  const movimientos = [
    ...devoluciones.map((devolucion) => ({
      fecha: devolucion.creadoEn,
      tipo: devolucion.esCambio ? 'Cambio' : 'Devolución',
      numero: numero(devolucion.numero),
      recibo: numero(devolucion.pedido.recibo?.numero),
      productos: devolucion.items
        .map(
          (item) =>
            `${item.producto.nombre} ${cantidadConUnidad(item.cantidad, item.producto.unidad)}`,
        )
        .join(', '),
      valor: pesos(devolucion.valor),
      motivo: devolucion.motivo,
      hizo: devolucion.hechaPor.nombre,
      autorizo: devolucion.autorizadaPor.nombre,
    })),
    ...anuladas.map((pedido) => {
      const registro = registros.find((r) => r.entidadId === pedido.id);
      const detalle = /** @type {{ motivo?: string, autorizadoPor?: { nombre?: string } }} */ (
        registro?.detalle ?? {}
      );
      const lineas = pedido._count.items;
      return {
        fecha: registro?.fecha ?? /** @type {Date} */ (pedido.cerradoEn),
        tipo: 'Anulación',
        numero: '',
        recibo: numero(pedido.recibo?.numero),
        productos: `${lineas} ${lineas === 1 ? 'producto' : 'productos'}`,
        valor: pesos(pedido.total),
        motivo: detalle.motivo ?? '',
        hizo: registro?.usuario?.nombre ?? '',
        autorizo: detalle.autorizadoPor?.nombre ?? registro?.usuario?.nombre ?? '',
      };
    }),
    ...mermas.map((merma) => {
      const cantidad = aDecimal(merma.cantidad).abs();
      const causa = merma.causaMerma ? CAUSAS_MERMA[merma.causaMerma] : '';
      return {
        fecha: merma.fecha,
        tipo: 'Merma',
        numero: '',
        recibo: '',
        productos: `${merma.producto.nombre} ${cantidadConUnidad(cantidad, merma.producto.unidad)}`,
        // A costo: lo que se perdió. Sin costo, no se sabe cuánto (queda vacío).
        valor: merma.costoUnitario ? pesos(cantidad.times(aDecimal(merma.costoUnitario))) : null,
        motivo: [causa, merma.motivo].filter(Boolean).join(': '),
        hizo: merma.usuario?.nombre ?? '',
        autorizo: '',
      };
    }),
  ];
  return movimientos
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime())
    .map((movimiento) => ({ ...movimiento, fecha: horaDeColombia(movimiento.fecha) }));
}
