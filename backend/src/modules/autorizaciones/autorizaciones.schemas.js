// @ts-check
// Esquemas Zod del PIN de autorización y de las autorizaciones de la caja (SuperZenda).
import { z } from 'zod';
import { esquemaId } from '../../lib/esquemas.js';
import { esquemaCantidad } from '../pedidos/pedidos.schemas.js';

/**
 * Acciones de la caja que, si las hace un cajero, necesitan el PIN de quien autoriza:
 * - quitar_producto: quitar (o bajar la cantidad de) un producto ya escaneado.
 * - cancelar_venta: descartar la venta completa antes de cobrarla.
 */
export const ACCIONES_CON_PIN = /** @type {const} */ (['quitar_producto', 'cancelar_venta']);

/** Roles que autorizan en la caja y por eso tienen PIN. */
export const AUTORIZAN = /** @type {const} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
]);

/** Intentos fallidos seguidos antes de bloquear el PIN. */
export const MAXIMO_INTENTOS_PIN = 5;
/** Minutos que queda bloqueado el PIN. */
export const MINUTOS_BLOQUEO_PIN = 5;

/** Máximo de productos que se describen en una autorización (una venta grande cancelada). */
export const MAXIMO_PRODUCTOS_AUTORIZADOS = 300;

/** Un PIN: de 4 a 6 dígitos. */
export const esquemaPin = z
  .string()
  .trim()
  .regex(/^\d{4,6}$/, 'el PIN debe tener de 4 a 6 dígitos');

/**
 * Indica si un PIN es de los primeros que alguien probaría: todos los dígitos iguales (0000)
 * o seguidos hacia arriba o hacia abajo (1234, 98765).
 * @param {string} pin
 */
export function esPinFacilDeAdivinar(pin) {
  const digitos = [...pin].map(Number);
  const pasos = digitos.slice(1).map((digito, indice) => digito - digitos[indice]);
  const todosIguales = pasos.every((paso) => paso === 0);
  const seguidos = pasos.every((paso) => paso === 1) || pasos.every((paso) => paso === -1);
  return todosIguales || seguidos;
}

/** PUT /autorizaciones/pin: crear o cambiar el PIN propio, confirmando con la contraseña. */
export const esquemaGuardarPin = z.object({
  contrasena: z.string().min(1, 'es obligatoria').max(200),
  pin: esquemaPin.refine(
    (pin) => !esPinFacilDeAdivinar(pin),
    'el PIN es muy fácil de adivinar: no uses todos los dígitos iguales ni seguidos',
  ),
});

/**
 * POST /autorizaciones: autorizar una acción de la caja.
 * - Si quien está en la caja puede autorizar (supervisor, administrador o dueño), basta con la
 *   acción y sus productos: la autoriza él mismo.
 * - Si es un cajero, llegan también quien autoriza (`supervisorId`) y su PIN.
 */
export const esquemaAutorizar = z
  .object({
    accion: z.enum(ACCIONES_CON_PIN),
    supervisorId: esquemaId.optional(),
    pin: esquemaPin.optional(),
    // Lo que se quita: cada producto con la cantidad que sale de la venta.
    productos: z
      .array(z.object({ productoId: esquemaId, cantidad: esquemaCantidad }))
      .min(1, 'envíe al menos un producto')
      .max(MAXIMO_PRODUCTOS_AUTORIZADOS),
  })
  .refine((datos) => (datos.supervisorId === undefined) === (datos.pin === undefined), {
    message: 'quien autoriza y su PIN van juntos',
    path: ['pin'],
  });
