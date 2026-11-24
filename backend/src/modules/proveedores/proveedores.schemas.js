// @ts-check
// Esquemas Zod de los proveedores de un supermercado (SuperZenda).
import { z } from 'zod';
import {
  alMenosUnCampo,
  esquemaBooleanoEnUrl,
  esquemaTelefono,
  textoObligatorio,
} from '../../lib/esquemas.js';

/** Máximo de días de crédito que se aceptan (la base también lo revisa). */
export const MAXIMO_PLAZO_DIAS = 365;

/** Lo que se puede escribir de un proveedor. */
const camposDelProveedor = {
  // Como se le conoce en la tienda: "Distribuidora La 14", "Postobón".
  nombre: textoObligatorio(120),
  // Solo dígitos; el dígito de verificación, si se escribe, va después de un guion.
  nit: z
    .string()
    .trim()
    .regex(/^\d{5,15}(-\d)?$/, 'solo dígitos, sin puntos (el de verificación después de un guion)')
    .nullable(),
  // El vendedor o la persona con quien se habla.
  contacto: textoObligatorio(120).nullable(),
  telefono: esquemaTelefono.nullable(),
  // Días de crédito: una compra a crédito vence a los N días. 0 = paga de contado.
  plazoDias: z
    .int('debe ser un número entero de días')
    .min(0, 'mínimo 0')
    .max(MAXIMO_PLAZO_DIAS, `máximo ${MAXIMO_PLAZO_DIAS} días`),
  notas: z.string().trim().max(300, 'máximo 300 caracteres').nullable(),
};

/** POST /proveedores */
export const esquemaCrearProveedor = z.object({
  nombre: camposDelProveedor.nombre,
  nit: camposDelProveedor.nit.optional(),
  contacto: camposDelProveedor.contacto.optional(),
  telefono: camposDelProveedor.telefono.optional(),
  plazoDias: camposDelProveedor.plazoDias.optional(),
  notas: camposDelProveedor.notas.optional(),
});

/** PATCH /proveedores/:id: al menos un valor. Un proveedor no se borra: se desactiva. */
export const esquemaActualizarProveedor = alMenosUnCampo(
  z.object({ ...camposDelProveedor, activo: z.boolean() }).partial(),
);

/** GET /proveedores?activo=true */
export const esquemaFiltrosProveedores = z.object({ activo: esquemaBooleanoEnUrl.optional() });
