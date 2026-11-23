// @ts-check
// Documentación del historial de la consola de Zenda (/plataforma/historial).
import { esquemaFiltrosHistorial } from '../../modules/consola/historial.routes.js';
import { operacionDeConsola, parametros, respuesta } from '../ayudantes.js';
import { ID } from '../ejemplos.js';
import { ID_CUENTA_ZENDA } from './consola.js';

export const documentacionConsolaHistorial = {
  '/plataforma/historial': {
    get: operacionDeConsola({
      etiqueta: 'Consola · Historial',
      resumen: 'Qué hizo cada cuenta de Zenda',
      descripcion: `
Todo lo que hicieron las cuentas de Zenda, de lo más reciente a lo más antiguo (máximo 200):

- **Planes** (\`entidad: planes\`): \`crear_plan\` y \`editar_plan\`. \`detalle\` trae el plan
  creado, o lo de antes y lo nuevo de lo que cambió.
- **Negocios** (\`entidad: tenants\`): \`crear_negocio\`, \`registrar_pago_suscripcion\` y
  \`cambiar_suscripcion\`. Esto queda también en la auditoría de cada negocio.
- **Cuentas de Zenda** (\`entidad: cuentas_zenda\`): \`crear_cuenta_zenda\` y
  \`cambiar_cuenta_zenda\` (contraseña o desactivación), hechas con
  \`scripts/crear-cuenta-zenda.js\`.

Cada registro trae quién lo hizo (\`cuenta\`) y el nombre de lo que se cambió
(\`entidadNombre\`: el negocio, el plan o la cuenta; \`null\` si ya no existe). Los registros
nunca se editan ni se borran.

**Filtros:** \`entidad\` y \`entidadId\` (por ejemplo, la historia de un plan o de un negocio),
\`cuentaId\` (lo que hizo una cuenta), \`accion\`, y \`desde\` / \`hasta\` en AAAA-MM-DD (hora de
Colombia; \`hasta\` incluye todo ese día).`,
      parametros: parametros('query', esquemaFiltrosHistorial, {
        entidad: { descripcion: 'planes, tenants o cuentas_zenda.', ejemplo: 'tenants' },
        entidadId: {
          descripcion: 'La clave del plan, o el id del negocio o de la cuenta.',
          ejemplo: ID.negocio,
        },
        cuentaId: {
          descripcion: 'Solo lo que hizo esta cuenta de Zenda.',
          ejemplo: ID_CUENTA_ZENDA,
        },
        accion: { descripcion: 'Solo esta acción.', ejemplo: 'registrar_pago_suscripcion' },
        desde: { descripcion: 'Desde este día (AAAA-MM-DD).', ejemplo: '2026-11-01' },
        hasta: { descripcion: 'Hasta este día, incluido (AAAA-MM-DD).', ejemplo: '2026-11-30' },
      }),
      respuestas: {
        200: respuesta('Los registros.', {
          registros: [
            {
              id: '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
              fecha: '2026-11-24T14:05:00.000Z',
              accion: 'editar_plan',
              entidad: 'planes',
              entidadId: 'restaurante',
              detalle: {
                antes: { maxUsuarios: 10 },
                despues: { maxUsuarios: 12 },
              },
              cuenta: { id: ID_CUENTA_ZENDA, nombre: 'Kevin Acevedo' },
              entidadNombre: 'Restaurante',
            },
            {
              id: '1f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f9',
              fecha: '2026-11-19T15:02:11.000Z',
              accion: 'registrar_pago_suscripcion',
              entidad: 'tenants',
              entidadId: ID.negocio,
              detalle: {
                anterior: { plan: 'restaurante', cicloPago: null, venceEl: '2026-11-19' },
                nuevo: { plan: 'restaurante', cicloPago: 'mensual', venceEl: '2026-12-19' },
                nota: 'Nequi, $120.000',
              },
              cuenta: { id: ID_CUENTA_ZENDA, nombre: 'Kevin Acevedo' },
              entidadNombre: 'La Industria',
            },
          ],
        }),
      },
      errores: ['400'],
    }),
  },
};
