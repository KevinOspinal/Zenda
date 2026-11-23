// @ts-check
// Esquemas de los negocios en la consola de Zenda.
import { z } from 'zod';
import { esquemaClavePlan, esquemaRegistroNegocio } from '../negocios/negocios.schemas.js';

/** Estados de la suscripción (ver negocios/suscripcion.js). */
const ESTADOS = /** @type {const} */ (['prueba', 'al_dia', 'por_vencer', 'vencida', 'suspendida']);

/** GET /plataforma/negocios?buscar=industria&estado=por_vencer */
export const esquemaFiltrosNegocios = z.object({
  // Parte del nombre (sin importar mayúsculas) o el inicio del NIT. Vacío: todos.
  buscar: z.string().trim().max(120, 'máximo 120 caracteres').optional(),
  estado: z.enum(ESTADOS, 'estado inválido').optional(),
});

/** /plataforma/negocios/:id */
export const esquemaIdNegocio = z.object({ id: z.uuid('id de negocio inválido') });

/** POST /plataforma/negocios: el negocio con la cuenta de su dueño, probando un plan. */
export const esquemaCrearNegocio = z.object({
  negocio: esquemaRegistroNegocio.shape.negocio,
  // El dueño entra con este correo y esta contraseña; la puede cambiar desde su perfil.
  dueno: esquemaRegistroNegocio.shape.cuenta,
  // El plan que prueba el primer mes. Por defecto, Restaurante.
  plan: esquemaClavePlan.default('restaurante'),
});
