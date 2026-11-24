// @ts-check
// Esquemas de los negocios en la consola de Zenda.
import { z } from 'zod';
import { TIPOS_NEGOCIO } from '../../config/nichos.js';
import {
  esquemaClavePlan,
  esquemaRegimen,
  esquemaRegistroNegocio,
} from '../negocios/negocios.schemas.js';

/** Estados de la suscripción (ver negocios/suscripcion.js). */
const ESTADOS = /** @type {const} */ (['prueba', 'al_dia', 'por_vencer', 'vencida', 'suspendida']);

/** Restaurante (Zenda) o supermercado (SuperZenda). */
const esquemaTipoNegocio = z.enum(TIPOS_NEGOCIO, 'el tipo debe ser restaurante o supermercado');

/** GET /plataforma/negocios?buscar=industria&estado=por_vencer&tipo=supermercado */
export const esquemaFiltrosNegocios = z.object({
  // Parte del nombre (sin importar mayúsculas) o el inicio del NIT. Vacío: todos.
  buscar: z.string().trim().max(120, 'máximo 120 caracteres').optional(),
  estado: z.enum(ESTADOS, 'estado inválido').optional(),
  tipo: esquemaTipoNegocio.optional(),
});

/** /plataforma/negocios/:id */
export const esquemaIdNegocio = z.object({ id: z.uuid('id de negocio inválido') });

/** POST /plataforma/negocios: el negocio con la cuenta de su dueño, probando un plan. */
export const esquemaCrearNegocio = z.object({
  // Sin régimen, empieza con el inicial de su tipo (ver REGIMEN_INICIAL en config/nichos.js).
  negocio: esquemaRegistroNegocio.shape.negocio.extend({
    regimenImpuesto: esquemaRegimen.optional(),
  }),
  // Restaurante (Zenda) o supermercado (SuperZenda). No se cambia después.
  tipoNegocio: esquemaTipoNegocio.default('restaurante'),
  // El dueño entra con este correo y esta contraseña; la puede cambiar desde su perfil.
  dueno: esquemaRegistroNegocio.shape.cuenta,
  // El plan que prueba el primer mes, de su tipo. Por defecto, Restaurante o Super.
  plan: esquemaClavePlan.optional(),
});
