// @ts-check
// Esquemas Zod del inventario.
import { z } from 'zod';
import { aDecimal } from '../../lib/dinero.js';
import { esquemaId } from '../../lib/esquemas.js';
import { esquemaCantidad } from '../pedidos/pedidos.schemas.js';

/** Cantidad con signo y máximo 3 decimales, entregada como texto para convertirla a Decimal. */
const esquemaCantidadConSigno = z
  .union([z.string().trim(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^-?\d{1,9}(\.\d{1,3})?$/, 'debe ser un número con máximo 3 decimales'))
  .refine((valor) => !aDecimal(valor).isZero(), 'no puede ser cero');

/**
 * POST /inventario/movimientos
 * - compra: entrada de mercancía, siempre positiva.
 * - ajuste: corrección por conteo físico, rotura o pérdida; positiva o negativa y con motivo.
 * Las ventas no se registran aquí: las genera el cobro de los pedidos.
 */
export const esquemaRegistrarMovimiento = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('compra'),
    productoId: esquemaId,
    cantidad: esquemaCantidadConSigno.refine(
      (valor) => aDecimal(valor).greaterThan(0),
      'una compra debe ser positiva',
    ),
  }),
  z.object({
    tipo: z.literal('ajuste'),
    productoId: esquemaId,
    cantidad: esquemaCantidadConSigno,
    // Obligatorio: un ajuste puede ocultar un faltante, por eso queda en la auditoría.
    motivo: z.string().trim().min(3, 'explique el motivo del ajuste').max(300),
  }),
]);

/** GET /inventario/:productoId/movimientos y /kardex */
export const esquemaParamsProducto = z.object({ productoId: esquemaId });

const fecha = z.iso.date('use el formato AAAA-MM-DD');

/** GET /inventario/:productoId/kardex?desde=AAAA-MM-DD&hasta=AAAA-MM-DD (días de Colombia). */
export const esquemaFiltrosKardex = z
  .object({ desde: fecha.optional(), hasta: fecha.optional() })
  .refine(({ desde, hasta }) => !desde || !hasta || desde <= hasta, {
    message: '"desde" no puede ser posterior a "hasta"',
    path: ['desde'],
  });

/** Por qué se pierde la mercancía en una merma (SuperZenda). */
export const CAUSAS_MERMA = /** @type {const} */ (['vencido', 'danado', 'consumo_interno', 'otro']);

/** Nota opcional de una merma o un conteo. */
const esquemaNota = z.string().trim().min(1, 'es obligatorio').max(300, 'máximo 300 caracteres');

/** POST /inventario/mermas: lo que se pierde de un producto (sale del inventario). */
export const esquemaRegistrarMerma = z
  .object({
    productoId: esquemaId,
    // Cuánto se pierde, positivo: 3 unidades, 0.750 kg.
    cantidad: esquemaCantidad,
    causa: z.enum(CAUSAS_MERMA, 'causa inválida'),
    nota: esquemaNota.optional(),
  })
  // "Otro" no dice nada: hay que explicarlo.
  .refine((merma) => merma.causa !== 'otro' || merma.nota !== undefined, {
    message: 'explique qué pasó',
    path: ['nota'],
  });

/** Productos que puede traer un conteo de una vez (una góndola o una bodega). */
export const MAXIMO_PRODUCTOS_POR_CONTEO = 500;

/** Cantidad contada: cero o más, con máximo 3 decimales. */
const esquemaContado = z
  .union([z.string().trim(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d{1,9}(\.\d{1,3})?$/, 'debe ser cero o más, con máximo 3 decimales'));

/** POST /inventario/conteos: lo que se contó de cada producto; las diferencias se ajustan. */
export const esquemaRegistrarConteo = z.object({
  items: z
    .array(z.object({ productoId: esquemaId, contado: esquemaContado }))
    .min(1, 'el conteo no tiene productos')
    .max(MAXIMO_PRODUCTOS_POR_CONTEO, `máximo ${MAXIMO_PRODUCTOS_POR_CONTEO} productos por conteo`)
    .refine(
      (items) => new Set(items.map((item) => item.productoId)).size === items.length,
      'un producto aparece dos veces: deje una sola cantidad',
    ),
  // Por ejemplo, "Góndola de aseo" o "Conteo de fin de mes".
  nota: esquemaNota.optional(),
});
