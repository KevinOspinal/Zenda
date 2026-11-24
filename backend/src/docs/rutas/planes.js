// @ts-check
// Documentación de /planes.
import { TODOS, operacion, respuesta } from '../ayudantes.js';

export const documentacionPlanes = {
  '/planes': {
    get: operacion({
      etiqueta: 'Planes',
      resumen: 'Ver el catálogo de planes de Zenda',
      roles: TODOS,
      descripcion: `
Los planes que Zenda ofrece hoy (sin los archivados), en orden, y los **módulos** que se
encienden o se apagan según el plan.

- \`planes\`: clave, nombre, para quién es (\`descripcion\`), precio mensual y anual (el anual
  vale 10 meses), límite de usuarios (\`maxUsuarios\`; \`null\` = ilimitados), en SuperZenda
  cuántas cajas trae (\`maxCajas\`; \`null\` = ilimitadas) y los módulos que trae.
- \`modulos\`: cada módulo opcional con su nombre y qué trae. Lo que no está en esta lista viene
  en todos los planes: mesas, mostrador y cocina; pedidos, cobro, caja y arqueo; el menú con
  opciones; el resumen de cada turno; los usuarios y la configuración.

Los módulos que tiene cada negocio (su plan con sus ajustes) vienen en
\`GET /negocios/actual\` (\`modulos\`).`,
      respuestas: {
        200: respuesta('El catálogo.', {
          planes: [
            {
              clave: 'esencial',
              nombre: 'Esencial',
              descripcion: 'Cafeterías y negocios pequeños',
              precioMensual: '70000',
              precioAnual: '700000',
              maxUsuarios: 3,
              maxCajas: null,
              modulos: [],
            },
            {
              clave: 'restaurante',
              nombre: 'Restaurante',
              descripcion: 'Restaurantes con meseros, cocina y domicilios',
              precioMensual: '120000',
              precioAnual: '1200000',
              maxUsuarios: 10,
              maxCajas: null,
              modulos: ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes'],
            },
          ],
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
  },
};
