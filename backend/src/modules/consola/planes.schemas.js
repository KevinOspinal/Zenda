// @ts-check
// Esquemas de los planes en la consola de Zenda.
import { z } from 'zod';
import { CLAVES_MODULOS } from '../../config/modulos.js';
import { TIPOS_NEGOCIO } from '../../config/nichos.js';
import { alMenosUnCampo, esquemaMonto, textoObligatorio } from '../../lib/esquemas.js';
import { esquemaClavePlan, esquemaMaxCajas } from '../negocios/negocios.schemas.js';

/** Lo que se puede escribir de un plan, al crearlo o al editarlo. */
const camposDelPlan = {
  nombre: textoObligatorio(60),
  // Para quién es, como en la página de ventas. null la borra.
  descripcion: z.string().trim().max(200, 'máximo 200 caracteres').nullable(),
  precioMensual: esquemaMonto,
  // Por costumbre vale 10 meses, pero no se obliga.
  precioAnual: esquemaMonto,
  // null = usuarios ilimitados.
  maxUsuarios: z
    .int('debe ser un número entero')
    .min(1, 'mínimo 1 usuario')
    .max(1000, 'máximo 1000 usuarios')
    .nullable(),
  // Cajas de un supermercado (SuperZenda); null = ilimitadas. Los planes de restaurante no
  // tienen varias cajas.
  maxCajas: esquemaMaxCajas.nullable(),
  modulos: z.array(z.enum(CLAVES_MODULOS, 'módulo inválido')).max(CLAVES_MODULOS.length * 2),
  // Orden en que se muestran los planes (menor primero).
  orden: z.int('debe ser un número entero').min(0, 'mínimo 0').max(1000, 'máximo 1000'),
};

/** /plataforma/planes/:clave */
export const esquemaClaveDelPlan = z.object({ clave: esquemaClavePlan });

/** POST /plataforma/planes */
export const esquemaCrearPlan = z
  .object({
    // Identificador estable que usa el API; no se puede cambiar después.
    clave: z
      .string()
      .trim()
      .regex(
        /^[a-z][a-z0-9_]{1,39}$/,
        'usa de 2 a 40 letras minúsculas sin tildes, números o _, empezando por una letra',
      ),
    nombre: camposDelPlan.nombre,
    // Para qué tipo de negocio es: restaurante (Zenda) o supermercado (SuperZenda). No se cambia
    // después.
    tipoNegocio: z
      .enum(TIPOS_NEGOCIO, 'el tipo debe ser restaurante o supermercado')
      .default('restaurante'),
    descripcion: camposDelPlan.descripcion.optional(),
    precioMensual: camposDelPlan.precioMensual,
    precioAnual: camposDelPlan.precioAnual,
    // Obligatorio (aunque sea null): olvidarlo no debe dar usuarios ilimitados.
    maxUsuarios: camposDelPlan.maxUsuarios,
    // En un plan de supermercado es obligatorio (aunque sea null), por lo mismo. En uno de
    // restaurante no va.
    maxCajas: camposDelPlan.maxCajas.optional(),
    modulos: camposDelPlan.modulos.default([]),
    // Si no se manda, queda de último.
    orden: camposDelPlan.orden.optional(),
  })
  .superRefine((plan, contexto) => {
    if (plan.tipoNegocio === 'supermercado' && plan.maxCajas === undefined) {
      contexto.addIssue({
        code: 'custom',
        path: ['maxCajas'],
        message: 'indique cuántas cajas trae (null = ilimitadas)',
      });
    }
    if (plan.tipoNegocio === 'restaurante' && typeof plan.maxCajas === 'number') {
      contexto.addIssue({
        code: 'custom',
        path: ['maxCajas'],
        message: 'los planes de restaurante tienen una sola caja',
      });
    }
  });

/** PATCH /plataforma/planes/:clave: al menos un valor. La clave y el tipo no se cambian. */
export const esquemaEditarPlan = alMenosUnCampo(
  z
    .object({
      ...camposDelPlan,
      // Archivado: ya no se puede asignar; los negocios que lo tienen lo conservan.
      archivado: z.boolean(),
    })
    .partial(),
);
