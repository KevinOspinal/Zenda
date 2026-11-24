// @ts-check
// Validación de las entradas de los puntos por compra (SuperZenda).
import { z } from 'zod';
import { esquemaId } from '../../lib/esquemas.js';

/** :clienteId en la ruta. */
export const esquemaParamsCliente = z.object({ clienteId: esquemaId });
