// @ts-check
// Esquemas Zod de las cajas físicas de un supermercado (SuperZenda).
import { z } from 'zod';
import { alMenosUnCampo, textoObligatorio } from '../../lib/esquemas.js';

/** Nombre de la caja con la que empieza un supermercado. */
export const NOMBRE_PRIMERA_CAJA = 'Caja 1';

/** Lo que se puede escribir de una caja. */
const camposDeLaCaja = {
  // Como se ve en la caja y en el cierre: "Caja 1", "Caja rápida".
  nombre: textoObligatorio(40),
  // Orden en que se muestran (menor primero).
  orden: z.int('debe ser un número entero').min(0, 'mínimo 0').max(1000, 'máximo 1000'),
};

/** POST /cajas */
export const esquemaCrearCaja = z.object({
  nombre: camposDeLaCaja.nombre,
  // Si no se manda, queda de última.
  orden: camposDeLaCaja.orden.optional(),
});

/** PATCH /cajas/:id: al menos un valor. Una caja no se borra: se desactiva. */
export const esquemaActualizarCaja = alMenosUnCampo(
  z.object({ ...camposDeLaCaja, activa: z.boolean() }).partial(),
);
