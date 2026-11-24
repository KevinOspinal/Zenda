// @ts-check
// Esquemas Zod de la venta rápida de SuperZenda (POST /ventas).
import { z } from 'zod';
import { esquemaId, esquemaMonto } from '../../lib/esquemas.js';
import { esquemaCantidad, esquemaCobrar } from '../pedidos/pedidos.schemas.js';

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
});
