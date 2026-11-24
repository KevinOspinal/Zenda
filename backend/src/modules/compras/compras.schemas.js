// @ts-check
// Esquemas Zod de las compras a proveedores (SuperZenda).
import { z } from 'zod';
import { aDecimal } from '../../lib/dinero.js';
import { esquemaBooleanoEnUrl, esquemaId, esquemaMonto } from '../../lib/esquemas.js';
import { esquemaCantidad } from '../pedidos/pedidos.schemas.js';

/** Productos distintos que puede traer una compra (un pedido grande de un mayorista). */
export const MAXIMO_LINEAS_POR_COMPRA = 300;

const METODOS_PAGO = /** @type {const} */ (['efectivo', 'tarjeta', 'transferencia', 'otro']);

const fecha = z.iso.date('use el formato AAAA-MM-DD');

/** Un producto de la compra: cuánto llegó y cuánto costó cada unidad (o cada kilo). */
const esquemaItemCompra = z.object({
  productoId: esquemaId,
  cantidad: esquemaCantidad,
  // Lo que se le paga al proveedor por una unidad. Puede ser 0 (una bonificación).
  costoUnitario: esquemaMonto,
});

/** POST /compras */
export const esquemaCrearCompra = z
  .object({
    // La app genera una por compra y la repite si reintenta: la compra no se duplica.
    claveIdempotencia: z.uuid('claveIdempotencia debe ser un UUID'),
    proveedorId: esquemaId,
    // El número de la factura o la remisión del proveedor.
    numeroFactura: z.string().trim().min(1, 'es obligatorio').max(40).optional(),
    formaPago: z.enum(['contado', 'credito'], 'debe ser contado o credito'),
    // Solo a crédito. Si no se manda, vence a los días de plazo del proveedor.
    venceEl: fecha.optional(),
    notas: z.string().trim().max(300, 'máximo 300 caracteres').optional(),
    items: z
      .array(esquemaItemCompra)
      .min(1, 'la compra no tiene productos')
      .max(MAXIMO_LINEAS_POR_COMPRA, `máximo ${MAXIMO_LINEAS_POR_COMPRA} productos por compra`),
  })
  .refine((compra) => compra.formaPago === 'credito' || compra.venceEl === undefined, {
    message: 'una compra de contado no tiene vencimiento',
    path: ['venceEl'],
  })
  .refine(
    (compra) => new Set(compra.items.map((item) => item.productoId)).size === compra.items.length,
    { message: 'un producto aparece dos veces: sume las cantidades en una línea', path: ['items'] },
  );

/** GET /compras?proveedorId=...&desde=...&hasta=...&porPagar=true */
export const esquemaFiltrosCompras = z
  .object({
    proveedorId: esquemaId.optional(),
    desde: fecha.optional(),
    hasta: fecha.optional(),
    // true: solo las que tienen saldo; false: solo las pagadas.
    porPagar: esquemaBooleanoEnUrl.optional(),
  })
  .refine(({ desde, hasta }) => !desde || !hasta || desde <= hasta, {
    message: '"desde" no puede ser posterior a "hasta"',
    path: ['desde'],
  });

/** POST /compras/:id/pagos: un pago o un abono a una compra a crédito. */
export const esquemaPagarCompra = z.object({
  monto: esquemaMonto.refine((valor) => aDecimal(valor).greaterThan(0), 'debe ser mayor que cero'),
  metodo: z.enum(METODOS_PAGO, 'método de pago inválido'),
  nota: z.string().trim().max(200, 'máximo 200 caracteres').optional(),
});
