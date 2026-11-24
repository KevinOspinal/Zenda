// @ts-check
// Validación de las entradas del fiado (SuperZenda): el cupo de un cliente y sus abonos.
import { z } from 'zod';
import { aDecimal } from '../../lib/dinero.js';
import { esquemaId, esquemaMonto } from '../../lib/esquemas.js';

/** Métodos con que se recibe un abono (con fiado no se abona al fiado). */
export const METODOS_ABONO = /** @type {const} */ ([
  'efectivo',
  'tarjeta',
  'transferencia',
  'otro',
]);

/** Parámetro :clienteId de las rutas. */
export const esquemaParamsCliente = z.object({ clienteId: esquemaId });

/** PATCH /fiado/:clienteId/cupo: hasta cuánto se le fía. null = ya no se le fía. */
export const esquemaCambiarCupo = z.object({
  cupo: esquemaMonto.nullable(),
});

/** POST /fiado/:clienteId/abonos: un pago del cliente en la caja de este equipo. */
export const esquemaRegistrarAbono = z.object({
  cajaId: esquemaId,
  monto: esquemaMonto.refine((valor) => aDecimal(valor).greaterThan(0), 'debe ser mayor que cero'),
  metodo: z.enum(METODOS_ABONO, 'método de pago inválido'),
  nota: z.string().trim().min(1, 'es obligatorio').max(200, 'máximo 200 caracteres').optional(),
});
