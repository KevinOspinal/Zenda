// @ts-check
// Documentación de /cajas: las cajas físicas de un supermercado (SuperZenda).
import { esquemaParamsId } from '../../lib/esquemas.js';
import { esquemaActualizarCaja, esquemaCrearCaja } from '../../modules/cajas/cajas.schemas.js';
import { TODOS, cuerpo, operacion, parametros, respuesta } from '../ayudantes.js';
import { ID } from '../ejemplos.js';

const EDITAN_CAJAS = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);

const CAJA = {
  id: ID.caja,
  tenantId: ID.negocio,
  nombre: 'Caja 1',
  activa: true,
  orden: 1,
  creadoEn: '2026-11-26T12:00:00.000Z',
};

export const documentacionCajas = {
  '/cajas': {
    get: operacion({
      etiqueta: 'Cajas',
      resumen: 'Las cajas y cuáles están abiertas',
      roles: TODOS,
      nicho: 'supermercado',
      descripcion: `
Las cajas del supermercado en orden, cada una con su turno abierto (\`turno\`, \`null\` si está
cerrada) y quién la abrió, **sin montos**: el cajero la usa para elegir la caja de su equipo.

\`limite\` dice cuántas cajas **activas** permite el plan (\`null\` = ilimitadas) y \`activas\`
cuántas hay.`,
      respuestas: {
        200: respuesta('Las cajas.', {
          cajas: [
            {
              ...CAJA,
              turno: {
                id: ID.turno,
                abiertoEn: '2026-11-26T13:00:00.000Z',
                abiertoPor: { id: ID.cajero, nombre: 'Camilo Torres' },
              },
            },
            {
              ...CAJA,
              id: '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e',
              nombre: 'Caja 2',
              orden: 2,
              turno: null,
            },
          ],
          limite: 4,
          activas: 2,
        }),
      },
    }),
    post: operacion({
      etiqueta: 'Cajas',
      resumen: 'Crear una caja',
      roles: [...EDITAN_CAJAS],
      nicho: 'supermercado',
      descripcion: `
Crea una caja activa. Si no se manda \`orden\`, queda de última.

- El plan limita las cajas activas: si ya llegó, responde 422 \`LIMITE_DE_CAJAS\`.
- El nombre es único en el negocio (409 \`CAJA_YA_EXISTE\`).`,
      cuerpo: cuerpo(esquemaCrearCaja, {
        ejemplo: { nombre: 'Caja 3' },
        descripciones: {
          nombre: 'Como se ve en la caja y en el cierre.',
          orden: 'Orden en que se muestran (menor primero).',
        },
      }),
      respuestas: { 201: respuesta('Caja creada.', { ...CAJA, nombre: 'Caja 3', orden: 3 }) },
      errores: ['400', '409', '422'],
    }),
  },

  '/cajas/{id}': {
    patch: operacion({
      etiqueta: 'Cajas',
      resumen: 'Renombrar, ordenar, activar o desactivar una caja',
      roles: [...EDITAN_CAJAS],
      nicho: 'supermercado',
      descripcion: `
Una caja **no se borra** (sus turnos la nombran): se desactiva y deja de salir para vender.

- No se desactiva una caja abierta: primero se cierra (409 \`CAJA_ABIERTA\`).
- Volver a activarla necesita cupo en el plan (422 \`LIMITE_DE_CAJAS\`).`,
      parametros: parametros('path', esquemaParamsId, {
        id: { descripcion: 'Id de la caja.', ejemplo: ID.caja },
      }),
      cuerpo: cuerpo(esquemaActualizarCaja, {
        ejemplo: { activa: false },
        descripciones: {
          nombre: 'Nombre nuevo.',
          orden: 'Orden en que se muestran (menor primero).',
          activa: 'false la desactiva; true la vuelve a activar.',
        },
      }),
      respuestas: { 200: respuesta('Caja actualizada.', { ...CAJA, activa: false }) },
      errores: ['400', '404', '409', '422'],
    }),
  },
};
