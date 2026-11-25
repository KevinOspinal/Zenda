// @ts-check
// Esquemas Zod de la venta rápida de SuperZenda (POST /ventas).
import { z } from 'zod';
import { esquemaId, esquemaMonto } from '../../lib/esquemas.js';
import { esquemaCantidad, esquemaCobrar } from '../pedidos/pedidos.schemas.js';

/** Hasta cuántas horas después puede llegar una venta hecha sin internet. */
export const HORAS_MAXIMAS_SIN_CONEXION = 72;
/** Tolerancia para el reloj del equipo, que puede ir un poco adelantado. */
const TOLERANCIA_DEL_RELOJ_MS = 5 * 60 * 1000;

/** Líneas que puede tener una venta (una compra grande de supermercado). */
export const MAXIMO_LINEAS_POR_VENTA = 300;

/** POST /ventas: la venta completa y cómo se paga. */
export const esquemaVenta = z.object({
  // Lo genera la caja al empezar la venta y lo repite si reintenta: la venta no se duplica.
  uuidOffline: z.uuid('uuidOffline debe ser un UUID'),
  // La caja de este equipo: la venta va al turno abierto de esa caja.
  cajaId: esquemaId,
  // Cada línea como se escaneó. Lo pesado lleva decimales (1.250 kg).
  items: z
    .array(z.object({ productoId: esquemaId, cantidad: esquemaCantidad }))
    .min(1, 'la venta no tiene productos')
    .max(MAXIMO_LINEAS_POR_VENTA, `máximo ${MAXIMO_LINEAS_POR_VENTA} líneas por venta`),
  // El total que vio el cliente en la caja. Si no coincide con el de los precios actuales, la
  // venta no se cobra (409 TOTAL_CAMBIO).
  totalEsperado: esquemaMonto,
  pagos: esquemaCobrar.shape.pagos,
  // Cliente a cuyo nombre se factura. Sin cliente, va a "consumidor final".
  clienteId: esquemaId.optional(),
  // Solo en una venta hecha sin internet que llega después: cuándo se vendió de verdad. La
  // venta cuenta en esa hora (reportes, arqueo) y queda marcada como hecha sin conexión.
  vendidaEn: z.iso
    .datetime({ offset: true, error: 'vendidaEn debe ser una fecha y hora ISO' })
    .refine((fecha) => Date.parse(fecha) <= Date.now() + TOLERANCIA_DEL_RELOJ_MS, {
      error: 'vendidaEn no puede estar en el futuro',
    })
    .refine((fecha) => Date.parse(fecha) >= Date.now() - HORAS_MAXIMAS_SIN_CONEXION * 3_600_000, {
      error: `una venta sin conexión debe llegar antes de ${HORAS_MAXIMAS_SIN_CONEXION} horas`,
    })
    .optional(),
});
