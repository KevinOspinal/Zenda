// @ts-check
// Documentación de los puntos por compra de SuperZenda: /puntos (quiénes tienen y el historial).
import { esquemaParamsCliente } from '../../modules/puntos/puntos.schemas.js';
import { operacion, parametros, respuesta } from '../ayudantes.js';
import { ID } from '../ejemplos.js';

const GERENCIA = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);
const SUPERVISAN = /** @type {const} */ ([...GERENCIA, 'supervisor']);
const EN_LA_CAJA = /** @type {const} */ ([...SUPERVISAN, 'cajero']);

const REGLAS = { pesosPorPunto: '1000.00', valorDelPunto: '10.00' };
const CLIENTE = {
  id: ID.cliente,
  nombre: 'Rosa Elena Pérez',
  tipoDocumento: 'CC',
  numeroDocumento: '43123456',
  telefono: '3104567890',
  puntos: 1250,
  valorEnPesos: '12500.00',
};

const parametroCliente = parametros('path', esquemaParamsCliente, {
  clienteId: { descripcion: 'Id del cliente.', ejemplo: ID.cliente },
});

export const documentacionPuntos = {
  '/puntos': {
    get: operacion({
      etiqueta: 'Puntos',
      resumen: 'Quiénes tienen puntos',
      roles: [...SUPERVISAN],
      nicho: 'supermercado',
      modulo: 'clientes',
      descripcion: `
Los clientes con puntos, de los que más tienen a los que menos (máximo 500), con lo que valen al
pagar (\`valorEnPesos\`); los puntos que hay en total (\`enCirculacion\`) y las reglas del
programa (\`pesosPorPunto\`: cada cuántos pesos pagados se gana 1 punto; \`valorDelPunto\`:
cuánto vale un punto al pagar). Las reglas se cambian en PATCH /negocios/actual.`,
      respuestas: {
        200: respuesta('Los puntos de los clientes.', {
          reglas: REGLAS,
          enCirculacion: 1250,
          valorEnPesos: '12500.00',
          conPuntos: 1,
          clientes: [CLIENTE],
        }),
      },
      errores: [],
    }),
  },

  '/puntos/{clienteId}': {
    get: operacion({
      etiqueta: 'Puntos',
      resumen: 'Puntos e historial de un cliente',
      roles: [...EN_LA_CAJA],
      nicho: 'supermercado',
      modulo: 'clientes',
      descripcion: `
Los puntos del cliente, lo que valen, las reglas del programa y su historial del más reciente al
más antiguo (máximo 200): \`ganados\` con una compra, \`usados\` para pagar (en negativo) y
\`anulacion\` (se anuló la venta) y \`devolucion\` (devolvió productos de la venta), cada uno
con los puntos que le quedaron (\`saldo\`).

Para pagar con puntos, cobre la venta con el método \`puntos\` y el \`clienteId\` (POST /ventas):
se descuentan los puntos que cubren ese valor; si no le alcanzan responde 422
\`PUNTOS_INSUFICIENTES\`. Al cobrar a nombre de un cliente, gana puntos por lo que pagó con dinero.`,
      parametros: parametroCliente,
      respuestas: {
        200: respuesta('Puntos e historial.', {
          cliente: CLIENTE,
          reglas: REGLAS,
          movimientos: [
            {
              id: ID.pedido,
              tipo: 'ganados',
              puntos: 87,
              saldo: 1250,
              creadoEn: '2026-11-18T18:00:00.000Z',
              pedido: { id: ID.pedido, numero: 31, total: '87300.00' },
              usuario: { id: ID.dueno, nombre: 'Camilo Torres' },
            },
          ],
        }),
      },
      errores: ['400', '404'],
    }),
  },
};
