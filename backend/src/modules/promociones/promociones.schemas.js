// @ts-check
// Validación de las promociones (SuperZenda). Cada tipo pide sus propios datos.
import { z } from 'zod';
import { aDecimal } from '../../lib/dinero.js';
import { esquemaId, esquemaMonto } from '../../lib/esquemas.js';
import { esquemaCantidad } from '../pedidos/pedidos.schemas.js';

const fecha = z.iso.date('use el formato AAAA-MM-DD').nullable().optional();

/** Lo que tienen todas las promociones. */
const comunes = {
  productoId: esquemaId,
  nombre: z.string().trim().min(1, 'escriba el nombre').max(80, 'máximo 80 caracteres'),
  // Días en que rige, los dos incluidos (hora de Colombia). Sin fecha: desde ya o sin fin.
  desde: fecha,
  hasta: fecha,
  activa: z.boolean().optional(),
};

/** POST /promociones y PUT /promociones/:id: la promoción completa. */
export const esquemaPromocion = z
  .discriminatedUnion('tipo', [
    z.object({
      ...comunes,
      tipo: z.literal('descuento'),
      porcentaje: esquemaMonto.refine(
        (valor) => aDecimal(valor).greaterThan(0) && aDecimal(valor).lessThan(100),
        'debe estar entre 0 y 100',
      ),
    }),
    z.object({
      ...comunes,
      tipo: z.literal('lleve_pague'),
      lleve: z.number('debe ser un número').int('sin decimales').min(2, 'mínimo 2').max(99),
      pague: z.number('debe ser un número').int('sin decimales').min(1, 'mínimo 1').max(98),
    }),
    z.object({
      ...comunes,
      tipo: z.literal('precio_por_cantidad'),
      cantidadMinima: esquemaCantidad,
      precioPromocion: esquemaMonto.refine(
        (valor) => aDecimal(valor).greaterThan(0),
        'debe ser mayor que cero',
      ),
    }),
  ])
  .refine((promocion) => promocion.tipo !== 'lleve_pague' || promocion.lleve > promocion.pague, {
    message: 'lleve debe ser mayor que pague',
    path: ['pague'],
  })
  .refine(
    (promocion) => !promocion.desde || !promocion.hasta || promocion.desde <= promocion.hasta,
    {
      message: 'la fecha final no puede ser antes de la inicial',
      path: ['hasta'],
    },
  );
