// @ts-check
// Documentación del fiado de SuperZenda: /fiado (quién debe, estado de cuenta, cupo y abonos).
import {
  esquemaCambiarCupo,
  esquemaParamsCliente,
  esquemaRegistrarAbono,
} from '../../modules/fiado/fiado.schemas.js';
import { cuerpo, operacion, parametros, respuesta } from '../ayudantes.js';
import { ID } from '../ejemplos.js';

const GERENCIA = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);
const SUPERVISAN = /** @type {const} */ ([...GERENCIA, 'supervisor']);
const EN_LA_CAJA = /** @type {const} */ ([...SUPERVISAN, 'cajero']);

const CLIENTE = {
  id: ID.cliente,
  nombre: 'Rosa Elena Pérez',
  tipoDocumento: 'CC',
  numeroDocumento: '43123456',
  telefono: '3104567890',
  cupoFiado: '300000.00',
  saldoFiado: '125000.00',
  disponible: '175000.00',
};

const parametroCliente = parametros('path', esquemaParamsCliente, {
  clienteId: { descripcion: 'Id del cliente.', ejemplo: ID.cliente },
});

export const documentacionFiado = {
  '/fiado': {
    get: operacion({
      etiqueta: 'Fiado',
      resumen: 'Quién debe',
      roles: [...SUPERVISAN],
      nicho: 'supermercado',
      modulo: 'clientes',
      descripcion: `
Los clientes con cupo de fiado o que deben algo, del que más debe al que menos, con lo que les
queda de cupo (\`disponible\`) y cuándo abonaron por última vez; y el total por cobrar.`,
      respuestas: {
        200: respuesta('Las cuentas de fiado.', {
          porCobrar: '125000.00',
          conDeuda: 1,
          clientes: [{ ...CLIENTE, ultimoAbonoEn: '2026-11-20T15:00:00.000Z' }],
        }),
      },
      errores: [],
    }),
  },

  '/fiado/{clienteId}': {
    get: operacion({
      etiqueta: 'Fiado',
      resumen: 'Estado de cuenta de un cliente',
      roles: [...EN_LA_CAJA],
      nicho: 'supermercado',
      modulo: 'clientes',
      descripcion: `
El cupo del cliente, lo que debe, lo que le queda y sus movimientos del más reciente al más
antiguo (máximo 200): \`venta\` (sube lo que debe), \`abono\` y \`anulacion\` (lo bajan, en
negativo), cada uno con lo que quedó debiendo (\`saldo\`).

Para fiar, cobre la venta con el método \`fiado\` y el \`clienteId\` (POST /ventas): si no tiene
cupo responde 422 \`SIN_CUPO_DE_FIADO\` y si no le alcanza, 422 \`CUPO_EXCEDIDO\`.`,
      parametros: parametroCliente,
      respuestas: {
        200: respuesta('Estado de cuenta.', {
          cliente: CLIENTE,
          movimientos: [
            {
              id: ID.pedido,
              tipo: 'venta',
              monto: '125000.00',
              saldo: '125000.00',
              metodo: null,
              nota: null,
              creadoEn: '2026-11-18T18:00:00.000Z',
              pedido: { id: ID.pedido, numero: 31, total: '125000.00' },
              usuario: { id: ID.dueno, nombre: 'Camilo Torres' },
            },
          ],
        }),
      },
      errores: ['400', '404'],
    }),
  },

  '/fiado/{clienteId}/cupo': {
    patch: operacion({
      etiqueta: 'Fiado',
      resumen: 'Cambiar el cupo de fiado',
      roles: [...GERENCIA],
      nicho: 'supermercado',
      modulo: 'clientes',
      descripcion: `
Hasta cuánto se le fía al cliente; \`null\` para no fiarle más. Bajarlo de lo que debe no le
cobra nada: solo no se le fía más hasta que abone. Queda en la **auditoría**.`,
      parametros: parametroCliente,
      cuerpo: cuerpo(esquemaCambiarCupo, {
        ejemplo: { cupo: '300000' },
        descripciones: { cupo: 'En pesos, o `null`.' },
      }),
      respuestas: { 200: respuesta('El cliente con su cupo nuevo.', CLIENTE) },
      errores: ['400', '404'],
    }),
  },

  '/fiado/{clienteId}/abonos': {
    post: operacion({
      etiqueta: 'Fiado',
      resumen: 'Recibir un abono',
      roles: [...EN_LA_CAJA],
      nicho: 'supermercado',
      modulo: 'clientes',
      descripcion: `
Un pago del cliente en la caja de este equipo, que debe estar abierta (409 \`CAJA_CERRADA\`).
El efectivo entra al cajón: suma en \`abonosEnEfectivo\` y en el efectivo esperado del turno.
No puede pasar de lo que debe (422 \`ABONO_MAYOR_AL_SALDO\`; 409 \`SIN_DEUDA\` si no debe nada).
Queda en la **auditoría**.`,
      parametros: parametroCliente,
      cuerpo: cuerpo(esquemaRegistrarAbono, {
        ejemplo: { cajaId: ID.caja, monto: '50000', metodo: 'efectivo' },
        descripciones: {
          cajaId: 'La caja de este equipo.',
          monto: 'En pesos, mayor que cero y no más de lo que debe.',
          metodo: '`efectivo`, `tarjeta`, `transferencia` u `otro`.',
        },
      }),
      respuestas: {
        201: respuesta('Abono recibido: el cliente con lo que debe ahora.', {
          cliente: { ...CLIENTE, saldoFiado: '75000.00', disponible: '225000.00' },
          movimiento: { id: ID.pedido, tipo: 'abono', monto: '-50000.00', saldo: '75000.00' },
        }),
      },
      errores: ['400', '403', '404', '409', '422'],
    }),
  },
};
