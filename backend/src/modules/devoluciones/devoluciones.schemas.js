// @ts-check
// Esquemas Zod de las devoluciones de SuperZenda.
import { z } from 'zod';
import { esquemaId, esquemaPin, textoObligatorio } from '../../lib/esquemas.js';
import { esquemaCantidad } from '../pedidos/pedidos.schemas.js';

/** Líneas que puede tener una devolución (las de una compra grande). */
export const MAXIMO_LINEAS_POR_DEVOLUCION = 300;

/** GET /devoluciones/venta/:pedidoId */
export const esquemaParamsVenta = z.object({ pedidoId: esquemaId });

/**
 * POST /devoluciones: lo que el cliente devuelve de una venta.
 * - Si quien está en la caja es un cajero, llegan también quien autoriza y su PIN.
 * - `claveIdempotencia` la genera la caja: si la misma devolución llega dos veces, el dinero no
 *   sale dos veces.
 */
export const esquemaDevolver = z
  .object({
    pedidoId: esquemaId,
    // La caja de este equipo: el efectivo sale del cajón de su turno abierto.
    cajaId: esquemaId,
    claveIdempotencia: z.uuid('claveIdempotencia debe ser un UUID'),
    motivo: textoObligatorio(300),
    // El cliente se lleva otros productos a cambio.
    esCambio: z.boolean().default(false),
    items: z
      .array(
        z.object({
          // La línea de la venta (items de GET /devoluciones/venta/:pedidoId).
          itemId: esquemaId,
          cantidad: esquemaCantidad,
          // Llegó dañado: no vuelve a la venta, sale como merma.
          danado: z.boolean().default(false),
        }),
      )
      .min(1, 'elige al menos un producto para devolver')
      .max(MAXIMO_LINEAS_POR_DEVOLUCION)
      .refine(
        (items) => new Set(items.map((item) => item.itemId)).size === items.length,
        'cada producto de la venta va una sola vez',
      ),
    supervisorId: esquemaId.optional(),
    pin: esquemaPin.optional(),
  })
  .refine((datos) => (datos.supervisorId === undefined) === (datos.pin === undefined), {
    message: 'quien autoriza y su PIN van juntos',
    path: ['pin'],
  });
