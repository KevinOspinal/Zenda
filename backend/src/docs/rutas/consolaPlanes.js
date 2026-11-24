// @ts-check
// Documentación de los planes en la consola de Zenda (/plataforma/planes).
import {
  esquemaClaveDelPlan,
  esquemaCrearPlan,
  esquemaEditarPlan,
} from '../../modules/consola/planes.schemas.js';
import { cuerpo, operacionDeConsola, parametros, respuesta } from '../ayudantes.js';

/** Un plan como lo ve la consola. */
const PLAN_EN_LA_CONSOLA = {
  clave: 'restaurante',
  nombre: 'Restaurante',
  descripcion: 'Restaurantes con meseros, cocina y domicilios',
  precioMensual: '120000',
  precioAnual: '1200000',
  maxUsuarios: 10,
  maxCajas: null,
  modulos: ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes'],
  archivado: false,
  orden: 2,
  creadoEn: '2026-11-23T15:00:00.000Z',
  actualizadoEn: '2026-11-23T15:00:00.000Z',
  negocios: 12,
};

/** El plan de los ejemplos de crear. */
const PLAN_NUEVO = {
  clave: 'cafeteria_plus',
  nombre: 'Cafetería Plus',
  tipoNegocio: 'restaurante',
  descripcion: 'Cafeterías con domicilios',
  precioMensual: '95000',
  precioAnual: '950000',
  maxUsuarios: 5,
  modulos: ['domicilios', 'reportes'],
};

const EXPLICACION_PLAN = `
**Cada plan** trae su clave (no cambia), nombre, para quién es (\`descripcion\`), precio
mensual y anual, límite de usuarios (\`maxUsuarios\`; \`null\` = ilimitados), en SuperZenda
el límite de cajas (\`maxCajas\`; \`null\` = ilimitadas), módulos, si está archivado, su orden y
cuántos negocios lo tienen (\`negocios\`).`;

export const documentacionConsolaPlanes = {
  '/plataforma/planes': {
    get: operacionDeConsola({
      etiqueta: 'Consola · Planes',
      resumen: 'Todos los planes, también los archivados',
      descripcion: `
Todos los planes de Zenda, en su orden; los archivados van al final. Trae también los
**módulos** opcionales que se les pueden poner (los mismos de \`GET /planes\`).
${EXPLICACION_PLAN}`,
      respuestas: {
        200: respuesta('Los planes y los módulos.', {
          planes: [PLAN_EN_LA_CONSOLA],
          modulos: [
            {
              clave: 'domicilios',
              nombre: 'Domicilios',
              descripcion:
                'Pedidos a domicilio, domiciliarios y la pantalla de entregas del domiciliario',
            },
          ],
        }),
      },
    }),
    post: operacionDeConsola({
      etiqueta: 'Consola · Planes',
      resumen: 'Crear un plan',
      descripcion: `
Crea un plan del catálogo. Desde ese momento se ofrece en \`GET /planes\` y se puede asignar a
los negocios. Si no se manda \`orden\`, queda de último. Queda en el historial de la consola.

\`maxUsuarios\` es obligatorio: \`null\` (ilimitados) hay que pedirlo a propósito. En un plan de
supermercado también \`maxCajas\` (cuántas cajas activas trae); un plan de restaurante no lo
lleva (tiene una sola caja).

\`tipoNegocio\` dice para quién es: \`restaurante\` (Zenda, por defecto) o \`supermercado\`
(SuperZenda). No se cambia después, y sus módulos tienen que ser de ese tipo.

**Errores:** 409 \`PLAN_YA_EXISTE\` si ya hay un plan con esa clave (aunque esté archivado);
422 \`MODULO_DE_OTRO_TIPO\` si trae un módulo del otro tipo de negocio.`,
      cuerpo: cuerpo(esquemaCrearPlan, {
        ejemplo: PLAN_NUEVO,
        descripciones: {
          clave: 'Identificador del plan en el API. No se puede cambiar después.',
          tipoNegocio:
            '`restaurante` (Zenda) o `supermercado` (SuperZenda). Por defecto, `restaurante`.',
          maxUsuarios:
            'Usuarios con rol dueño, administrador, cajero o mesero. `null` = ilimitados.',
          maxCajas: 'Solo SuperZenda: cajas activas que trae. `null` = ilimitadas.',
          modulos: 'Los módulos opcionales que trae (ver `modulos` en la lista).',
          orden: 'Dónde se muestra (menor primero). Por defecto, de último.',
        },
      }),
      respuestas: {
        201: respuesta('El plan nuevo.', {
          ...PLAN_NUEVO,
          archivado: false,
          orden: 4,
          creadoEn: '2026-11-24T14:00:00.000Z',
          actualizadoEn: '2026-11-24T14:00:00.000Z',
          negocios: 0,
        }),
      },
      errores: ['400', '409', '422'],
    }),
  },

  '/plataforma/planes/{clave}': {
    patch: operacionDeConsola({
      etiqueta: 'Consola · Planes',
      resumen: 'Editar o archivar un plan',
      descripcion: `
Cambia el nombre, la descripción, los precios, el límite de usuarios, el de cajas (solo
SuperZenda), los módulos, el orden o si está archivado. Envía solo lo que cambia; la clave no se cambia. Queda en el historial de
la consola, con lo de antes y lo nuevo.

**Les llega a todos los negocios con este plan**, sin tocar sus ajustes (su plan
personalizado): si a Restaurante se le agrega auditoría, la tienen todos, menos los que la
tengan quitada en sus ajustes. Si un negocio ya tiene más usuarios (o cajas) que el límite
nuevo, no se le desactiva ninguno: solo no puede crear más.

**Archivar** (\`archivado: true\`): el plan ya no se ofrece ni se puede asignar; los negocios
que lo tienen lo conservan. Los planes con los que empiezan los negocios nuevos
(\`restaurante\` y \`super\`) no se pueden archivar.

**Tipo de negocio:** cada plan es de un tipo (\`tipoNegocio\`), que no se cambia. Sus módulos
tienen que ser de ese tipo (si no, 422 \`MODULO_DE_OTRO_TIPO\`): por ejemplo, los avisos al
mesero no van en un plan de SuperZenda.

📡 Si cambia algo que ven los negocios (nombre, precios, límite o módulos), cada negocio con
este plan lo recibe en vivo con \`negocio:plan\`.

**Errores:** 404 \`PLAN_NO_EXISTE\`; 422 \`PLAN_POR_DEFECTO\` al archivar \`restaurante\` o
\`super\`; 422 \`MODULO_DE_OTRO_TIPO\`; 422 \`CAJAS_SOLO_EN_SUPERMERCADOS\` si se le ponen cajas a
un plan de restaurante.`,
      parametros: parametros('path', esquemaClaveDelPlan, {
        clave: { descripcion: 'Clave del plan.', ejemplo: 'restaurante' },
      }),
      cuerpo: cuerpo(esquemaEditarPlan, {
        ejemplo: {
          modulos: [
            'domicilios',
            'avisos_mesero',
            'inventario',
            'clientes',
            'reportes',
            'auditoria',
          ],
        },
        descripciones: {
          archivado: 'true: ya no se ofrece; los negocios que lo tienen lo conservan.',
        },
      }),
      respuestas: {
        200: respuesta('El plan como quedó.', {
          ...PLAN_EN_LA_CONSOLA,
          modulos: [...PLAN_EN_LA_CONSOLA.modulos, 'auditoria'],
          actualizadoEn: '2026-11-24T14:05:00.000Z',
        }),
      },
      errores: ['400', '404', '422'],
    }),
  },
};
