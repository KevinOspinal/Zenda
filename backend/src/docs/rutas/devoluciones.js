// @ts-check
// Documentación de las devoluciones de SuperZenda: /devoluciones.
import { esquemaParamsId } from '../../lib/esquemas.js';
import { DIAS_PARA_DEVOLVER } from '../../modules/devoluciones/calculoDevoluciones.js';
import {
  esquemaDevolver,
  esquemaParamsVenta,
} from '../../modules/devoluciones/devoluciones.schemas.js';
import { cuerpo, operacion, parametros, respuesta } from '../ayudantes.js';
import { ID } from '../ejemplos.js';

const COBRAN = /** @type {const} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
]);

const ID_DEVOLUCION = '2a7c9e1b-4d3f-4b6a-8c5e-9f1d2b3a4c5e';
const ID_LINEA_LECHE = '8e6b5f4d-0a7c-4dbe-af9b-4c5d6e7f8a9b';
const ID_SUPERVISOR = '7d5a4e3c-9f6b-4cad-9e8a-3b4c5d6e7f8a';
const ID_CAJA = '4b2e1d0c-6f5a-4c3b-9a8d-7e6f5a4b3c2d';

/** Una devolución como la responden POST /devoluciones y GET /devoluciones/{id}. */
const DEVOLUCION = {
  id: ID_DEVOLUCION,
  numero: 3,
  valor: '3067.00',
  efectivo: '3067.00',
  puntosDevueltos: 0,
  puntosQuitados: 3,
  motivo: 'Se llevó la leche equivocada',
  esCambio: true,
  encabezado: {
    nombre: 'Supermercado El Ahorro',
    nit: '900777888',
    ciudad: 'Medellín',
    direccion: 'Calle 10 # 20-30',
    telefono: '604 444 5566',
  },
  creadoEn: '2026-12-03T15:20:00.000Z',
  hechaPor: { id: ID.cajero, nombre: 'Camilo Torres' },
  autorizadaPor: { id: ID_SUPERVISOR, nombre: 'Diana Ruiz' },
  turno: { caja: { nombre: 'Caja 1' } },
  pedido: {
    id: ID.pedido,
    numero: 1288,
    cerradoEn: '2026-12-02T19:45:00.000Z',
    recibo: { numero: 1288 },
    cliente: { nombre: 'Rosa Elena Pérez' },
  },
  items: [
    {
      id: '9f7c6a5e-1b8d-4ecf-b0ac-5d6e7f8a9b0c',
      cantidad: '1.000',
      valor: '3067.00',
      danado: false,
      producto: { nombre: 'Leche entera 1 L', unidad: 'unidad' },
    },
  ],
};

export const documentacionDevoluciones = {
  '/devoluciones/venta/{pedidoId}': {
    get: operacion({
      etiqueta: 'Devoluciones',
      resumen: 'Ver qué se puede devolver de una venta',
      roles: [...COBRAN],
      nicho: 'supermercado',
      descripcion: `
Cada producto de la venta con lo que se vendió (\`cantidad\`) y lo que ya se devolvió
(\`devuelto\`), su precio, el descuento de la promoción (\`descuento\`, de toda la línea) y las
devoluciones que ya tuvo.

\`venta.noSePuede\` dice por qué no se puede devolver nada (null si se puede): venta anulada o sin
cobrar, con factura electrónica (se devuelve con nota crédito, que llega con la facturación),
pasaron más de ${DIAS_PARA_DEVOLVER} días (\`devolverHasta\`) o ya se devolvió todo.

Lo que vale devolver unas unidades es lo que el cliente pagó por ellas: el descuento de la
promoción se reparte entre todas las unidades de la línea.`,
      parametros: parametros('path', esquemaParamsVenta, {
        pedidoId: { descripcion: 'Id de la venta (el pedidoId del recibo).', ejemplo: ID.pedido },
      }),
      respuestas: {
        200: respuesta('Lo que se puede devolver.', {
          venta: {
            id: ID.pedido,
            numero: 1288,
            recibo: 1288,
            cobradaEn: '2026-12-02T19:45:00.000Z',
            total: '29790.00',
            cliente: 'Rosa Elena Pérez',
            pagadoConPuntos: '0.00',
            devuelto: '0.00',
            devolverHasta: '2027-01-01T19:45:00.000Z',
            noSePuede: null,
          },
          items: [
            {
              id: ID_LINEA_LECHE,
              productoId: ID.gaseosa,
              nombre: 'Leche entera 1 L',
              unidad: 'unidad',
              cantidad: '3.000',
              precioUnitario: '4600.00',
              descuento: '4600.00',
              promocion: 'Leche 3x2',
              devuelto: '0',
            },
          ],
          devoluciones: [],
        }),
      },
      errores: ['400', '404'],
    }),
  },

  '/devoluciones': {
    post: operacion({
      etiqueta: 'Devoluciones',
      resumen: 'Devolver o cambiar productos de una venta',
      roles: [...COBRAN],
      nicho: 'supermercado',
      descripcion: `
El cliente devuelve productos de una venta cobrada con recibo, hasta ${DIAS_PARA_DEVOLVER} días
después de la compra. Con \`esCambio: true\` se lleva otros a cambio: la caja vende lo nuevo con
lo devuelto como parte del pago.

**Qué pasa**
- Se devuelve lo que pagó de verdad por esas unidades (con el descuento repartido).
- El dinero sale **en efectivo del cajón** del turno abierto de \`cajaId\`; lo que pagó con
  puntos vuelve en puntos. Si no hay tanto efectivo: 422 \`EFECTIVO_INSUFICIENTE\`.
- Cada producto **vuelve al inventario**; con \`danado: true\` entra y sale como **merma**.
- Al cliente se le ajustan los puntos: se le devuelve la parte de los que usó y se le quita la
  de los que ganó.
- Tiene su número (el del comprobante) y queda en la **auditoría** (\`devolver_productos\`).
- Una venta con devoluciones ya no se anula: lo que queda se devuelve.

**Quién la hace:** supervisor, administrador o dueño, ellos mismos. Un cajero envía también
\`supervisorId\` y su \`pin\` (sin ellos, 422 \`PIN_REQUERIDO\`).

Si llega dos veces la misma \`claveIdempotencia\`, responde 200 con la misma devolución: el
dinero no sale dos veces.`,
      cuerpo: cuerpo(esquemaDevolver, {
        ejemplo: {
          pedidoId: ID.pedido,
          cajaId: ID_CAJA,
          claveIdempotencia: '5c1e3a7b-2d4f-4e6a-9b8c-0d1e2f3a4b5c',
          motivo: 'Se llevó la leche equivocada',
          esCambio: true,
          items: [{ itemId: ID_LINEA_LECHE, cantidad: '1', danado: false }],
          supervisorId: ID_SUPERVISOR,
          pin: '4831',
        },
        descripciones: {
          pedidoId: 'La venta de donde salen los productos.',
          cajaId: 'La caja de este equipo: el efectivo sale de su turno abierto.',
          claveIdempotencia: 'La genera la caja; si reintenta, repite la misma.',
          motivo: 'Por qué se devuelve. Sale en el comprobante y en la auditoría.',
          esCambio: 'El cliente se lleva otros productos a cambio.',
          items: 'Cada línea de la venta que se devuelve, cuánto y si llegó dañado.',
          supervisorId: 'Solo si la hace un cajero: quién autoriza.',
          pin: 'Solo si la hace un cajero: el PIN de quien autoriza.',
        },
      }),
      respuestas: {
        201: respuesta('Devolución registrada.', { devolucion: DEVOLUCION, repetida: false }),
        200: respuesta('Ya había llegado: la misma devolución.', {
          devolucion: DEVOLUCION,
          repetida: true,
        }),
      },
      errores: ['400', '403', '404', '409', '422', '423'],
    }),
  },

  '/devoluciones/{id}': {
    get: operacion({
      etiqueta: 'Devoluciones',
      resumen: 'Ver una devolución',
      roles: [...COBRAN],
      nicho: 'supermercado',
      descripcion: `
Una devolución con todo lo de su comprobante (para reimprimirlo): el negocio con que se emitió,
la venta, los productos, quién la hizo y quién la autorizó.`,
      parametros: parametros('path', esquemaParamsId, {
        id: { descripcion: 'Id de la devolución.', ejemplo: ID_DEVOLUCION },
      }),
      respuestas: { 200: respuesta('La devolución.', DEVOLUCION) },
      errores: ['400', '404'],
    }),
  },
};
