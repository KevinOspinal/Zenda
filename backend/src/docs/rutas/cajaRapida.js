// @ts-check
// Documentación de la caja rápida de SuperZenda: /ventas y /autorizaciones.
import {
  AUTORIZAN,
  MAXIMO_INTENTOS_PIN,
  MINUTOS_BLOQUEO_PIN,
  esquemaAutorizar,
  esquemaGuardarPin,
} from '../../modules/autorizaciones/autorizaciones.schemas.js';
import { MAXIMO_LINEAS_POR_VENTA, esquemaVenta } from '../../modules/ventas/ventas.schemas.js';
import { cuerpo, operacion, respuesta } from '../ayudantes.js';
import { ID } from '../ejemplos.js';

const COBRAN = /** @type {const} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
]);

const ID_ARROZ = '5b3e2c1a-7d4f-4a8b-9c6e-1f2a3b4c5d6e';
const ID_TOMATE = '6c4f3d2b-8e5a-4b9c-8d7f-2a3b4c5d6e7f';
const ID_SUPERVISOR = '7d5a4e3c-9f6b-4cad-9e8a-3b4c5d6e7f8a';

/** Una venta de supermercado ya cobrada (lo que responde POST /ventas). */
const VENTA_COBRADA = {
  pedido: {
    id: ID.pedido,
    tenantId: ID.negocio,
    mesaId: null,
    turnoId: ID.turno,
    meseroId: ID.cajero,
    mesero: { nombre: 'Camilo Torres', rol: 'cajero' },
    clienteId: null,
    estado: 'pagado',
    tipo: 'mostrador',
    origen: 'local',
    numero: 42,
    nombreCliente: null,
    valorDomicilio: '0',
    subtotal: '17200',
    impuestos: '0',
    total: '17200',
    ajusteRedondeo: '0',
    propina: '0',
    uuidOffline: ID.uuidOffline,
    abiertoEn: '2026-11-25T15:02:10.000Z',
    enviadoACocinaEn: null,
    cerradoEn: '2026-11-25T15:02:10.050Z',
    items: [
      {
        id: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',
        productoId: ID_ARROZ,
        cantidad: '2',
        precioUnitario: '5600',
        tasaImpuesto: '0',
        estadoCocina: 'entregado',
        notas: null,
        producto: { nombre: 'Arroz blanco 1 kg' },
        opciones: [],
      },
      {
        id: 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e',
        productoId: ID_TOMATE,
        cantidad: '1.250',
        precioUnitario: '4800',
        tasaImpuesto: '0',
        estadoCocina: 'entregado',
        notas: null,
        producto: { nombre: 'Tomate chonto' },
        opciones: [],
      },
    ],
    pagos: [{ metodo: 'efectivo', monto: '17200', recibido: '20000', referencia: null }],
    mesa: null,
    cliente: null,
    recibo: { numero: 318, emitidoEn: '2026-11-25T15:02:10.050Z', encabezado: {} },
    propinaSugerida: '0.00',
  },
  cambio: '2800.00',
  advertencias: [],
  repetida: false,
};

export const documentacionCajaRapida = {
  '/ventas': {
    post: operacion({
      etiqueta: 'Caja rápida',
      resumen: 'Vender y cobrar de una vez',
      roles: [...COBRAN],
      nicho: 'supermercado',
      descripcion: `
La venta de la caja rápida: mientras se escanea, vive en la caja (responde al instante); al
cobrar llega **completa** con sus pagos. Se guarda como un pedido de mostrador ya **pagado**
(sin cocina), así la caja, el arqueo, el recibo y los reportes la cuentan como cualquier venta.

1. La caja de este equipo (\`cajaId\`, ver \`GET /cajas\`) debe estar **abierta** (si no, 409
   \`CAJA_CERRADA\`). Un cajero solo vende en la caja que él abrió (403
   \`CAJA_DE_OTRA_PERSONA\`).
2. Cada producto debe existir y estar activo. Lo que se vende por **unidades** no lleva
   decimales (422 \`CANTIDAD_INVALIDA\`); lo pesado sí (\`1.250\` kg). Hasta
   ${MAXIMO_LINEAS_POR_VENTA} líneas.
3. \`totalEsperado\` es el total que vio el cliente. Si con los precios actuales da otro (alguien
   cambió un precio mientras se vendía), no se cobra: 409 \`TOTAL_CAMBIO\` con el total nuevo. La
   caja actualiza los precios y cobra de nuevo.
4. Los pagos deben sumar exactamente el total (422 \`PAGO_NO_CUADRA\`); en efectivo,
   \`recibido\` calcula el **cambio**. No hay propina en SuperZenda.
5. Descuenta el inventario y emite el recibo, igual que \`POST /pedidos/{id}/cobrar\`.

**Sin duplicados:** \`uuidOffline\` lo genera la caja al empezar la venta. Si la misma venta
llega dos veces (la señal se cayó y la caja reintentó), responde **200** con la venta que ya
estaba y \`repetida: true\`, sin cobrar otra vez.

**Sin internet:** la caja guarda la venta en el equipo y la envía al volver la conexión, con
\`vendidaEn\` (la hora real de la venta, hasta 72 horas antes). Cuenta en esa hora en los
reportes y queda con \`sinConexion: true\`.`,
      cuerpo: cuerpo(esquemaVenta, {
        ejemplo: {
          uuidOffline: ID.uuidOffline,
          cajaId: ID.caja,
          items: [
            { productoId: ID_ARROZ, cantidad: '2' },
            { productoId: ID_TOMATE, cantidad: '1.250' },
          ],
          totalEsperado: '17200',
          pagos: [{ metodo: 'efectivo', monto: '17200', recibido: '20000' }],
        },
        descripciones: {
          uuidOffline: 'Lo genera la caja al empezar la venta y lo repite si reintenta.',
          cajaId: 'La caja de este equipo: la venta va a su turno abierto.',
          items: 'Cada línea como se escaneó.',
          'items.cantidad': 'Unidades, o el peso en la unidad del producto (1.250 kg).',
          totalEsperado: 'El total que vio el cliente en la caja.',
          pagos: 'Uno o varios pagos que suman exactamente el total.',
          clienteId: 'Cliente a cuyo nombre se factura. Sin cliente, consumidor final.',
          vendidaEn: 'Solo si se vendió sin internet: cuándo se vendió (ISO 8601).',
        },
      }),
      respuestas: {
        201: respuesta('Venta cobrada, con el cambio que se da.', VENTA_COBRADA),
        200: respuesta('La venta ya había llegado: la misma, sin cobrar otra vez.', {
          ...VENTA_COBRADA,
          repetida: true,
        }),
      },
      errores: ['400', '404', '409', '422'],
    }),
  },

  '/autorizaciones/quienes-autorizan': {
    get: operacion({
      etiqueta: 'Caja rápida',
      resumen: 'Quiénes autorizan con su PIN',
      roles: [...COBRAN],
      nicho: 'supermercado',
      descripcion: `
Los supervisores, administradores y dueños activos que ya crearon su PIN, por nombre. La caja
los muestra para que quien autoriza se elija y escriba su PIN.`,
      respuestas: {
        200: respuesta('Quiénes autorizan.', [
          { id: ID_SUPERVISOR, nombre: 'Diana Ruiz', rol: 'supervisor' },
        ]),
      },
    }),
  },

  '/autorizaciones': {
    post: operacion({
      etiqueta: 'Caja rápida',
      resumen: 'Autorizar quitar un producto o cancelar una venta',
      roles: [...COBRAN],
      nicho: 'supermercado',
      descripcion: `
Lo delicado de la caja: **quitar un producto ya escaneado** (\`quitar_producto\`) o **cancelar la
venta** antes de cobrarla (\`cancelar_venta\`).

- Si quien está en la caja es supervisor, administrador o dueño, lo autoriza él mismo: basta
  con la acción y los productos.
- Si es un cajero, llegan también \`supervisorId\` y su \`pin\` (si falta: 422 \`PIN_REQUERIDO\`).
  Un PIN equivocado responde 422 \`PIN_INCORRECTO\` con los intentos que quedan; con
  ${MAXIMO_INTENTOS_PIN} seguidos se **bloquea ${MINUTOS_BLOQUEO_PIN} minutos** (423
  \`PIN_BLOQUEADO\`).

Queda en la **auditoría** en ese momento (\`quitar_producto_de_venta\` o \`cancelar_venta\`):
quién estaba en la caja, quién autorizó y qué se quitó, con el precio actual de cada producto.`,
      cuerpo: cuerpo(esquemaAutorizar, {
        ejemplo: {
          accion: 'quitar_producto',
          supervisorId: ID_SUPERVISOR,
          pin: '4831',
          productos: [{ productoId: ID_ARROZ, cantidad: '1' }],
        },
        descripciones: {
          accion: '`quitar_producto` o `cancelar_venta`.',
          supervisorId: 'Quien autoriza (de `GET /autorizaciones/quienes-autorizan`). Con su PIN.',
          pin: 'El PIN de quien autoriza.',
          productos: 'Lo que sale de la venta, con su cantidad.',
        },
      }),
      respuestas: {
        200: respuesta('Autorizado.', {
          autorizadoPor: { id: ID_SUPERVISOR, nombre: 'Diana Ruiz' },
        }),
      },
      errores: ['400', '404', '422', '423'],
    }),
  },

  '/autorizaciones/pin': {
    put: operacion({
      etiqueta: 'Caja rápida',
      resumen: 'Crear o cambiar mi PIN de autorización',
      roles: [...AUTORIZAN],
      nicho: 'supermercado',
      descripcion: `
El PIN con el que se autoriza en la caja de otro. De **4 a 6 dígitos** que no sean todos iguales
ni seguidos (\`0000\`, \`1234\`: 400). Pide la **contraseña** (401 \`CONTRASENA_INCORRECTA\`): quien
encuentre la sesión abierta en otro equipo no puede ponerse un PIN. Se guarda solo su hash,
desbloquea el PIN si estaba bloqueado y queda en la auditoría (\`cambiar_pin\`).`,
      cuerpo: cuerpo(esquemaGuardarPin, {
        ejemplo: { contrasena: 'mi-contraseña', pin: '4831' },
        descripciones: {
          contrasena: 'La contraseña con la que inicia sesión.',
          pin: 'El PIN nuevo.',
        },
      }),
      respuestas: { 204: respuesta('PIN guardado.') },
      errores: ['400'],
    }),
  },
};
