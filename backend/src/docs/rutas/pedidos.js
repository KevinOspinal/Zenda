// @ts-check
// Documentación de /pedidos.
import { esquemaParamsId } from '../../lib/esquemas.js';
import {
  esquemaActualizarDomicilio,
  esquemaAnular,
  esquemaCobrar,
  esquemaCrearPedido,
  esquemaDespachar,
  esquemaDividir,
  esquemaEstadoCocina,
  esquemaEstadoCocinaPedido,
  esquemaFiltrosPedidos,
  esquemaItem,
  esquemaParamsItem,
} from '../../modules/pedidos/pedidos.schemas.js';
import { ATIENDEN, TODOS, cuerpo, operacion, parametros, respuesta } from '../ayudantes.js';
import { ID, PEDIDO, PEDIDO_DOMICILIO } from '../ejemplos.js';

const COBRAN = /** @type {const} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
]);
const ANULAN = /** @type {const} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
]);

const idPedido = parametros('path', esquemaParamsId, {
  id: { descripcion: 'Id del pedido.', ejemplo: ID.pedido },
});
const idPedidoEItem = parametros('path', esquemaParamsItem, {
  id: { descripcion: 'Id del pedido.', ejemplo: ID.pedido },
  itemId: {
    descripcion: 'Id del ítem (está en la lista `items` del pedido).',
    ejemplo: ID.itemHamburguesa,
  },
});

const DESCRIPCIONES_ITEM = {
  productoId: 'Producto del menú (sácalo de `GET /menu`). Debe estar activo.',
  cantidad: 'Unidades, mayor que cero. Admite hasta 3 decimales (por ejemplo `0.5` porción).',
  notas: 'Indicaciones para la cocina, por ejemplo "Sin cebolla". Opcional.',
  opciones:
    'Ids de las opciones elegidas (término, adiciones...), de los grupos del producto en `GET /menu`. Los grupos obligatorios deben venir; las opciones con precio suman al precio del ítem.',
  claveIdempotencia:
    'UUID que la app genera en cada toque y repite si reintenta. Si ya llegó un ítem con esa clave, no se agrega otra vez. Opcional.',
};

/** El pedido de ejemplo ya cobrado. */
const PEDIDO_PAGADO = {
  ...PEDIDO,
  estado: 'pagado',
  cerradoEn: '2026-10-26T22:40:11.000Z',
  mesa: { ...PEDIDO.mesa, estado: 'libre' },
  pagos: [
    {
      id: ID.pago,
      tenantId: ID.negocio,
      pedidoId: ID.pedido,
      metodo: 'efectivo',
      monto: '20000',
      referencia: null,
      creadoEn: '2026-10-26T22:40:11.000Z',
    },
    {
      id: 'b2c3d4e5-f6a7-4890-9bcd-ef0123456789',
      tenantId: ID.negocio,
      pedidoId: ID.pedido,
      metodo: 'tarjeta',
      monto: '8000',
      referencia: 'APROB-123456',
      creadoEn: '2026-10-26T22:40:11.000Z',
    },
  ],
};

export const documentacionPedidos = {
  '/pedidos': {
    post: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Crear un pedido (en mesa, de mostrador o a domicilio)',
      roles: ATIENDEN,
      descripcion: `
Crea un pedido, con o sin productos iniciales. Cada pedido recibe un **número del día**
(\`numero\`: #1, #2...; vuelve a 1 cada día, en hora de Colombia) con el que se identifican los
que no tienen mesa.

**Tipos** (\`tipo\`; si no llega, \`mesa\` con \`mesaId\` y \`mostrador\` sin él)
- **mesa**: necesita \`mesaId\`; la mesa pasa a **ocupada**. Una mesa admite un solo pedido
  abierto (si ya tiene uno, 409 \`MESA_OCUPADA\`).
- **mostrador**: comer en el local sin mesa o recoger. \`nombreCliente\` sirve para llamarlo.
- **domicilio**: necesita \`nombreCliente\` y \`entrega\` (teléfono, dirección y **forma de
  pago**). Suma \`valorDomicilio\` al total (si no llega, el del negocio: $3.000 por defecto),
  por ahora sin impuesto: ⚠️ el contador debe confirmar cuál lleva. Solo lo registran
  **cajero, administrador y dueño** (si no, 403): los datos de entrega son personales (Ley 1581).
  Necesita el módulo **Domicilios** en el plan del negocio (si no, 403 \`MODULO_NO_INCLUIDO\`).
  Los domicilios que ya estaban en curso cuando se apagó el módulo se terminan normalmente.

**Forma de pago de un domicilio** (\`entrega.formaPago\`, obligatoria): decide su recorrido.

| | \`anticipado\` | \`contra_entrega\` |
| --- | --- | --- |
| Cobro | En la caja, antes de que salga | Cuando el domiciliario trae el dinero |
| Despachar | Solo pagado (409 \`DOMICILIO_SIN_PAGAR\`) | Cuando la cocina lo tiene listo |
| Al entregar | Termina | Queda **por liquidar** (entregado sin cobrar) |
| \`pagaCon\` | No aplica (400) | Opcional: el billete, para llevar el cambio |

\`entrega.ubicacionUrl\` (opcional): el enlace de Google Maps o Waze con la ubicación que
mandó el cliente; el domiciliario navega a ese punto exacto.

\`origen\` dice por dónde llegó (\`local\`, \`whatsapp\`, \`telefono\`, \`otro\`); sirve para
los reportes por canal. La propina solo se sugiere en mesa (\`propinaSugerida\` es 0 en los demás).

**Reglas**
- Requiere la **caja abierta** (si no, 409 \`CAJA_CERRADA\`).
- Cada ítem **copia el precio y el impuesto del momento**: si después cambia el menú,
  este pedido no se altera.
- Los totales se calculan solos (ver "Cómo se calculan los impuestos" al inicio).

**Pedidos sin internet (\`uuidOffline\`):** si la app vendió sin conexión, envía el UUID que
generó. Si el mismo pedido llega dos veces, la segunda vez **no se duplica**: responde
**200** con el pedido existente en lugar de 201.

📡 Avisa en tiempo real: \`pedido:creado\` y, si tiene mesa, \`mesa:estado\`.`,
      cuerpo: cuerpo(esquemaCrearPedido, {
        ejemplos: {
          mesa: {
            summary: 'Pedido en mesa con productos',
            value: {
              mesaId: ID.mesa,
              items: [
                { productoId: ID.hamburguesa, cantidad: 2, notas: 'Sin cebolla' },
                { productoId: ID.gaseosa, cantidad: 1 },
              ],
            },
          },
          mostrador: {
            summary: 'Venta de mostrador (sin mesa)',
            value: { items: [{ productoId: ID.gaseosa, cantidad: 2 }] },
          },
          domicilio: {
            summary: 'Domicilio que llegó por WhatsApp',
            value: {
              tipo: 'domicilio',
              origen: 'whatsapp',
              nombreCliente: 'Juan',
              entrega: {
                telefono: '3109876543',
                direccion: 'Calle 10 # 5-20, barrio San Antonio',
                indicaciones: 'Apto 302, timbre dañado',
                formaPago: 'contra_entrega',
                pagaCon: 50000,
              },
              items: [
                { productoId: ID.hamburguesa, cantidad: 2 },
                { productoId: ID.gaseosa, cantidad: 1 },
              ],
            },
          },
          offline: {
            summary: 'Pedido hecho sin internet',
            value: {
              uuidOffline: ID.uuidOffline,
              items: [{ productoId: ID.hamburguesa, cantidad: 1 }],
            },
          },
        },
        descripciones: {
          tipo: '`mesa`, `mostrador` o `domicilio`.',
          mesaId: 'Mesa del pedido (solo tipo `mesa`).',
          origen: 'Por dónde llegó: `local` (por defecto), `whatsapp`, `telefono` u `otro`.',
          nombreCliente: 'Nombre para llamar al cliente (obligatorio en domicilios).',
          entrega:
            'Solo domicilios: teléfono, dirección, indicaciones, forma de pago y con cuánto paga.',
          'entrega.formaPago': '`anticipado` (se cobra antes de salir) o `contra_entrega`.',
          'entrega.pagaCon':
            'Solo contra entrega: con cuánto paga en efectivo, para llevarle el cambio.',
          'entrega.ubicacionUrl': 'Enlace de Google Maps o Waze con la ubicación del cliente.',
          valorDomicilio: 'Solo domicilios. Si no llega, el valor por defecto del negocio.',
          uuidOffline: 'UUID generado por la app al vender sin internet. Evita duplicados.',
          items: 'Productos iniciales. Se pueden agregar más después.',
          ...Object.fromEntries(
            Object.entries(DESCRIPCIONES_ITEM).map(([campo, texto]) => [`items.${campo}`, texto]),
          ),
        },
      }),
      respuestas: {
        201: respuesta(
          'Pedido creado. 2 × $12.000 + 1 × $4.000 = $28.000 (base $25.925,92 + INC $2.074,08).',
          PEDIDO,
        ),
        200: respuesta(
          'El pedido ya existía (mismo `uuidOffline`): se devuelve sin duplicarlo.',
          PEDIDO,
        ),
      },
      errores: ['400', '404', '409', '422'],
    }),
    get: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Listar pedidos',
      roles: TODOS,
      descripcion: `
Los últimos 100 pedidos, del más reciente al más antiguo. Se pueden filtrar por estado y por mesa.

Cada pedido trae \`mesero\`: el nombre y el rol de quien lo tomó. Si lo tomó el dueño, el
administrador o el cajero, no tiene un mesero asignado: sus platos los puede llevar cualquiera.

**Para el mapa de mesas:** \`?activos=true&incluirItems=true\` trae en una sola petición los
pedidos que aún no se cobran ni se anulan, cada uno con sus ítems y el estado de cocina de
cada ítem.

**Para la cocina:** \`?cocina=true&incluirItems=true\` trae las comandas del tablero: pedidos
enviados a cocina con algún plato por entregar, **aunque ya se hayan cobrado** (el cliente pudo
pagar antes de que salieran sus platos). Los cobrados se incluyen durante 12 horas, para que no
se acumulen los platos que nadie marcó como entregados. Las ventas que se cobraron sin pasar por
la cocina no aparecen.

**Domicilios en curso:** \`?domicilios=true\` trae los domicilios de las últimas 24 horas que no
se han entregado **o que están por liquidar** (contra entrega, entregados y sin cobrar), con
sus ítems y sus datos de entrega.
- Cajero, administrador y dueño: todos.
- Domiciliario: solo los que lleva él. Es lo único que puede listar (otro filtro: 403).

Los datos de entrega (\`entrega\`) solo llegan a la caja y al domiciliario que lleva el pedido.

Solo se puede usar uno de estos filtros: \`estado\`, \`activos\`, \`cocina\` o \`domicilios\`
(si no, 400).`,
      parametros: parametros('query', esquemaFiltrosPedidos, {
        estado: {
          descripcion: '`abierto`, `enviado_a_cocina`, `pagado` o `anulado`.',
          ejemplo: 'abierto',
        },
        mesaId: { descripcion: 'Solo los pedidos de esta mesa.', ejemplo: ID.mesa },
        activos: {
          descripcion: '`true`: solo los abiertos y los que están en cocina.',
          ejemplo: 'true',
        },
        cocina: {
          descripcion:
            '`true`: las comandas de la cocina, incluidas las ya cobradas con platos por entregar.',
          ejemplo: 'true',
        },
        domicilios: {
          descripcion:
            '`true`: los domicilios sin entregar, con ítems y datos de entrega (solo la caja).',
          ejemplo: 'true',
        },
        incluirItems: {
          descripcion: '`true`: incluye los ítems de cada pedido (con el nombre del producto).',
          ejemplo: 'true',
        },
      }),
      respuestas: {
        200: respuesta('Lista de pedidos (sin ítems, salvo con `incluirItems=true`).', [
          {
            ...Object.fromEntries(
              Object.entries(PEDIDO).filter(
                ([campo]) => !['items', 'pagos', 'cliente', 'propinaSugerida'].includes(campo),
              ),
            ),
            mesa: { id: ID.mesa, nombre: 'Mesa 1' },
          },
        ]),
      },
      errores: ['400', '403'],
    }),
  },

  '/pedidos/{id}': {
    get: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Ver un pedido completo',
      roles: TODOS,
      descripcion: `
El pedido con sus ítems (en el orden en que se agregaron), pagos, mesa, cliente y quién lo
tomó (\`mesero\`: nombre y rol).

Trae \`propinaSugerida\`: la propina que el mesero le sugiere al cliente antes de cobrar.
Es el porcentaje del negocio (10 % por defecto, ver \`PATCH /negocios/actual\`) sobre el
**subtotal antes de impuestos**, en pesos enteros. Todas las respuestas que devuelven el
pedido completo la incluyen.

El domiciliario solo ve los domicilios que lleva él (otro: 404), con sus datos de entrega
mientras el domicilio esté en curso.`,
      parametros: idPedido,
      respuestas: { 200: respuesta('El pedido.', PEDIDO) },
      errores: ['400', '404'],
    }),
  },

  '/pedidos/{id}/items': {
    post: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Agregar un producto al pedido',
      roles: ATIENDEN,
      descripcion: `
Agrega un ítem y **recalcula los totales**. Funciona aunque el pedido ya esté en cocina:
la cocina recibe el cambio en tiempo real.

No se puede agregar a un pedido cobrado o anulado (409 \`PEDIDO_CERRADO\`), ni un
producto inactivo (422 \`PRODUCTO_INACTIVO\`).

**Opciones** (\`opciones\`): las del producto en \`GET /menu\`.
- El precio del ítem es el del plato **más sus adiciones** (\`precioUnitario\`), y cada opción
  queda en \`opciones\` del ítem con el precio con que se vendió.
- Cada adición lleva **su propio impuesto**. ⚠️ Pendiente de validar con un contador.
- 422 \`FALTAN_OPCIONES\` si falta un grupo obligatorio (por ejemplo, el término);
  422 \`DEMASIADAS_OPCIONES\` si se pasa del máximo; 422 \`OPCION_NO_VALIDA\` si una opción no
  es del producto o está inactiva.

**Reintentos sin duplicar** (\`claveIdempotencia\`): la app genera un UUID en cada toque y
lo repite si la señal se cae y vuelve a enviar. Si ya llegó un ítem con esa clave, **no se
agrega otra vez**: responde 200 con el pedido como está y sin aviso en tiempo real.

📡 Avisa en tiempo real con \`pedido:actualizado\`, que incluye la comanda completa.`,
      parametros: idPedido,
      cuerpo: cuerpo(esquemaItem, {
        ejemplo: {
          productoId: ID.hamburguesa,
          cantidad: 1,
          opciones: [ID.opcionTresCuartos, ID.opcionQueso],
          notas: 'Sin cebolla',
          claveIdempotencia: '3c9a1f6e-2b4d-4e8a-9f1c-7d5e6b4a2c10',
        },
        descripciones: DESCRIPCIONES_ITEM,
      }),
      respuestas: {
        200: respuesta(
          'Pedido con el ítem nuevo y los totales actualizados (o como estaba, si esa claveIdempotencia ya había llegado).',
          PEDIDO,
        ),
      },
      errores: ['400', '404', '409', '422'],
    }),
  },

  '/pedidos/{id}/items/{itemId}': {
    delete: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Quitar un producto del pedido',
      roles: ATIENDEN,
      descripcion: `
Quita un ítem y recalcula los totales. Solo si **la cocina no ha empezado a prepararlo**
(estado de cocina \`pendiente\`); si no, 409 \`ITEM_EN_PREPARACION\`.

📡 Avisa en tiempo real con \`pedido:actualizado\`.`,
      parametros: idPedidoEItem,
      respuestas: { 200: respuesta('Pedido sin el ítem y con los totales actualizados.', PEDIDO) },
      errores: ['400', '404', '409'],
    }),
  },

  '/pedidos/{id}/items/{itemId}/cocina': {
    patch: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Avanzar el estado de cocina de un producto',
      roles: TODOS,
      nicho: 'restaurante',
      descripcion: `
La cocina avanza cada ítem por separado, **solo hacia adelante**:

> \`pendiente\` → \`preparando\` → \`listo\` → \`entregado\`

Intentar retroceder o repetir un estado responde 409 \`CAMBIO_COCINA_INVALIDO\`.
Funciona aunque el pedido ya esté pagado (en comidas rápidas se cobra antes de cocinar).

**Quién marca cada paso** (si no, 403 \`SIN_PERMISO\`)
- \`preparando\` y \`listo\`: cocina, cajero, administrador y dueño. El mesero no: eso lo sabe la cocina.
- \`entregado\`: todos. La cocina solo en pedidos sin mesa (mostrador, "Ya salió"); en una mesa
  lo confirma el mesero.

Si el pedido ya se cobró, al entregar su último plato la mesa queda **libre** (si no tiene otra
cuenta en curso).

📡 Avisa en tiempo real con \`item:estado_cocina\`: cuando un ítem está **listo**, el mesero se entera.
Si un pedido cobrado entrega un plato, también \`mesa:estado\`.`,
      parametros: idPedidoEItem,
      cuerpo: cuerpo(esquemaEstadoCocina, {
        ejemplo: { estadoCocina: 'listo' },
        descripciones: { estadoCocina: 'Estado nuevo: `preparando`, `listo` o `entregado`.' },
      }),
      respuestas: { 200: respuesta('Pedido con el ítem actualizado.', PEDIDO) },
      errores: ['400', '403', '404', '409'],
    }),
  },

  '/pedidos/{id}/cocina': {
    patch: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Avanzar todos los platos de un pedido a la vez',
      roles: TODOS,
      nicho: 'restaurante',
      descripcion: `
Avanza de una vez los platos que pueden pasar a ese estado:
- \`listo\`: los pendientes y los que se preparan ("Todo listo" de la cocina).
- \`entregado\`: los que ya están listos ("Entregar todo" del mesero; "Ya salió" en mostrador).
  Lo que sigue en preparación se queda: se entrega cuando esté listo.

Mismas reglas de quién marca cada paso que \`PATCH /pedidos/{id}/items/{itemId}/cocina\`
(si no, 403 \`SIN_PERMISO\`). Si ningún plato puede pasar a ese estado, 409
\`NADA_QUE_AVANZAR\`. Si el pedido ya se cobró y salen sus últimos platos, la mesa queda
**libre** (si no tiene otra cuenta en curso).

📡 Avisa en tiempo real con **un solo** \`pedido:estado_cocina\` con todos los platos que
cambiaron, para que el mesero reciba un solo aviso por mesa. Si un pedido cobrado entrega
platos, también \`mesa:estado\`.`,
      parametros: idPedido,
      cuerpo: cuerpo(esquemaEstadoCocinaPedido, {
        ejemplo: { estadoCocina: 'entregado' },
        descripciones: { estadoCocina: '`listo` o `entregado`.' },
      }),
      respuestas: { 200: respuesta('Pedido con sus platos actualizados.', PEDIDO) },
      errores: ['400', '403', '404', '409'],
    }),
  },

  '/pedidos/{id}/enviar-cocina': {
    post: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Enviar el pedido a cocina',
      roles: ATIENDEN,
      nicho: 'restaurante',
      descripcion: `
Cambia el pedido a \`enviado_a_cocina\`. Sin cuerpo. El pedido debe tener al menos un
producto (si no, 409 \`PEDIDO_VACIO\`). Repetirlo no es un error.

Un pedido **ya cobrado** también se puede enviar (por ejemplo, un domicilio pagado por
transferencia antes de mandarlo a cocina): sigue \`pagado\` y la cocina lo ve igual. Uno
anulado, no (409 \`PEDIDO_ANULADO\`).

La primera vez guarda la hora en \`enviadoACocinaEn\`; reenviar no la cambia. Con ella la
cocina sigue viendo el pedido aunque se cobre antes de que salgan sus platos.

En una mesa, la mesa queda **ocupada** hasta que se entreguen los platos, aunque el pedido ya
esté cobrado.

📡 Avisa en tiempo real con \`pedido:enviado_a_cocina\`: **la comanda** con productos,
cantidades y notas. Si ya estaba cobrado, también \`mesa:estado\`.`,
      parametros: idPedido,
      respuestas: {
        200: respuesta('Pedido enviado a cocina.', {
          ...PEDIDO,
          estado: 'enviado_a_cocina',
          enviadoACocinaEn: '2026-10-26T22:16:40.512Z',
        }),
      },
      errores: ['400', '404', '409'],
    }),
  },

  '/pedidos/{id}/dividir': {
    post: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Dividir la cuenta',
      roles: ATIENDEN,
      nicho: 'restaurante',
      descripcion: `
Para cuando en una mesa cada persona paga lo suyo: pasa productos a una **cuenta nueva
en la misma mesa**. Cada cuenta se cobra por separado, así **cada persona puede tener su
propia factura**.

**Cómo funciona**
- Indica qué ítems pasan y **cuántas unidades** de cada uno. Ejemplo: de un ítem con
  2 hamburguesas puedes pasar 1; la otra se queda en la cuenta original.
- Los productos conservan su **precio, impuesto, notas, opciones y estado de cocina**.
- Los totales de ambas cuentas se recalculan; sumados, dan lo mismo que antes.
- La mesa sigue **ocupada** hasta que se cobren todas sus cuentas y se entreguen sus platos.
- Se puede dividir varias veces (por ejemplo, en tres cuentas).

**Errores**
- Pasar más unidades de las que tiene el ítem, o pasar **todo** (la cuenta original debe
  conservar algo): 422 \`DIVISION_INVALIDA\`.
- Un ítem que no es de este pedido: 404. Pedido ya cobrado o anulado: 409.

📡 Avisa en tiempo real: \`pedido:actualizado\` (la original) y \`pedido:creado\` (la nueva).`,
      parametros: idPedido,
      cuerpo: cuerpo(esquemaDividir, {
        ejemplo: {
          items: [
            { itemId: ID.itemHamburguesa, cantidad: 1 },
            { itemId: ID.itemGaseosa, cantidad: 1 },
          ],
        },
        descripciones: {
          items: 'Ítems que pasan a la cuenta nueva. Cada ítem puede aparecer una sola vez.',
          'items.itemId': 'Id del ítem (está en la lista `items` del pedido).',
          'items.cantidad':
            'Unidades que pasan a la cuenta nueva: todas las del ítem o solo una parte.',
        },
      }),
      respuestas: {
        201: respuesta(
          'Cuenta dividida. La original queda con 1 hamburguesa ($12.000) y la nueva con 1 hamburguesa y 1 gaseosa ($16.000).',
          {
            original: {
              ...PEDIDO,
              subtotal: '11111.11',
              impuestos: '888.89',
              total: '12000',
              items: [{ ...PEDIDO.items[0], cantidad: '1' }],
            },
            nuevo: {
              ...PEDIDO,
              id: 'c4d5e6f7-a8b9-4c0d-9e1f-2a3b4c5d6e7f',
              uuidOffline: 'e1f2a3b4-c5d6-4e7f-8a9b-0c1d2e3f4a5b',
              subtotal: '14814.81',
              impuestos: '1185.19',
              total: '16000',
              items: [
                {
                  ...PEDIDO.items[0],
                  id: 'f6a7b8c9-d0e1-4f2a-8b3c-4d5e6f7a8b9c',
                  pedidoId: 'c4d5e6f7-a8b9-4c0d-9e1f-2a3b4c5d6e7f',
                  cantidad: '1',
                },
                { ...PEDIDO.items[1], pedidoId: 'c4d5e6f7-a8b9-4c0d-9e1f-2a3b4c5d6e7f' },
              ],
            },
          },
        ),
      },
      errores: ['400', '404', '409', '422'],
    }),
  },

  '/pedidos/{id}/dividir/simular': {
    post: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Ver cómo quedaría la cuenta dividida',
      roles: ATIENDEN,
      nicho: 'restaurante',
      descripcion: `
La vista previa de **dividir la cuenta**, sin dividir nada: el total y el ahorro con
promociones que tendría cada cuenta. Recibe lo mismo que dividir y revisa las mismas reglas
(responde los mismos errores).

Sirve cuando el pedido tiene **promociones**: al dividir, cada cuenta las calcula con sus
propios platos. Por ejemplo, en un 2x1 de cerveza, si cada cerveza queda en una cuenta, ninguna
sale gratis.

No cambia el pedido ni avisa en tiempo real.`,
      parametros: idPedido,
      cuerpo: cuerpo(esquemaDividir, {
        ejemplo: { items: [{ itemId: ID.itemHamburguesa, cantidad: 1 }] },
        descripciones: {
          items: 'Ítems que pasarían a la cuenta nueva, como en dividir.',
          'items.itemId': 'Id del ítem (está en la lista `items` del pedido).',
          'items.cantidad': 'Unidades que pasarían a la cuenta nueva.',
        },
      }),
      respuestas: {
        200: respuesta('Cómo quedarían las dos cuentas.', {
          original: { total: '12000', ahorro: '0.00' },
          nuevo: { total: '16000', ahorro: '0.00' },
        }),
      },
      errores: ['400', '404', '409', '422'],
    }),
  },

  '/pedidos/{id}/cobrar': {
    post: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Cobrar el pedido',
      roles: [...COBRAN],
      descripcion: `
Cobra con **uno o varios pagos** (por ejemplo, parte en efectivo y parte con tarjeta).

**Recibo de venta:** si el negocio no factura electrónicamente (régimen \`no_responsable\`),
el cobro emite su recibo con el siguiente número consecutivo; el pedido lo trae en \`recibo\`
(\`numero\`, \`emitidoEn\` y los datos del negocio con que se emitió). Lo que entregó el
cliente en efectivo (\`recibido\`) queda guardado en el pago, para mostrar el cambio.

**Propina voluntaria** (Ley 1935 de 2018)
- El mesero le muestra al cliente la \`propinaSugerida\` del pedido y le **pregunta** si
  quiere darla. El cliente puede aceptarla, cambiar el valor o no darla.
- Si la da, se envía en \`propina\`. Si no, se omite el campo.
- La propina **no es venta del negocio**: no cambia el total, no lleva impuesto y la
  caja y los reportes la muestran aparte.
- No puede ser mayor que el total del pedido (422 \`PROPINA_EXCEDE_TOTAL\`), para evitar
  errores como un cero de más.
- En un supermercado (SuperZenda) no hay propina (422 \`PROPINA_NO_APLICA\`), y lo vendido
  queda **entregado** al cobrar: sale con el cliente, no pasa por una cocina.

**Reglas**
- Los pagos deben sumar **exactamente** el total **más la propina** (si no, 422
  \`PAGO_NO_CUADRA\`).
- \`monto\` es lo que se abona a la cuenta. En efectivo, envía \`recibido\` (el billete del
  cliente) y la respuesta trae el **cambio** a devolver. El cambio no entra a la caja.
- Se puede cobrar desde \`abierto\`: en comidas rápidas el cliente paga antes de que cocinen.
- Un domicilio **contra entrega** no se cobra antes de salir (409 \`COBRO_CONTRA_ENTREGA\`): se
  cobra cuando el domiciliario trae el dinero, aquí o con \`POST /domiciliarios/{id}/liquidar\`.
  Si el cliente ya pagó, cámbialo a \`anticipado\` con \`PATCH /pedidos/{id}/domicilio\`.
- Con \`clienteId\`, la factura irá a nombre de ese cliente; sin él, a "consumidor final".
  Necesita el módulo **Clientes** en el plan del negocio (si no, 403 \`MODULO_NO_INCLUIDO\`).

**Qué pasa al cobrar**
1. El pedido queda \`pagado\`. La mesa queda **libre** si no le falta nada; sigue **ocupada**:
   - mientras tenga platos de la cocina por entregar (se libera con el último), y
   - si el pedido no ha ido a la cocina: enseguida se envía
     (\`POST /pedidos/{id}/enviar-cocina\`) o, si no va a cocina, se entrega
     (\`POST /pedidos/{id}/entregar\`).
2. Los productos que controlan inventario **se descuentan del stock**. Si alguno queda en
   negativo, se cobra igual y llega en \`advertencias\`. Si el plan del negocio no trae el
   módulo **Inventario**, el stock se descuenta igual (queda al día si se vuelve a encender),
   pero \`advertencias\` llega vacío.

📡 Avisa en tiempo real: \`pedido:pagado\` y \`mesa:estado\`.`,
      parametros: idPedido,
      cuerpo: cuerpo(esquemaCobrar, {
        ejemplos: {
          mixto: {
            summary: 'Efectivo (con cambio) + tarjeta',
            value: {
              pagos: [
                { metodo: 'efectivo', monto: 20000, recibido: 50000 },
                { metodo: 'tarjeta', monto: 8000, referencia: 'APROB-123456' },
              ],
            },
          },
          propina: {
            summary: 'Con propina: el cliente acepta dar $3.000',
            value: {
              propina: 3000,
              pagos: [{ metodo: 'efectivo', monto: 31000, recibido: 50000 }],
            },
          },
          cliente: {
            summary: 'Transferencia con factura a nombre de un cliente',
            value: {
              pagos: [{ metodo: 'transferencia', monto: 28000, referencia: 'NEQUI-998877' }],
              clienteId: ID.cliente,
            },
          },
        },
        descripciones: {
          pagos: 'Uno o varios pagos (máximo 10) que suman exactamente el total más la propina.',
          propina:
            'Propina voluntaria que decidió dar el cliente, en pesos. Opcional: sin ella, los pagos suman solo el total.',
          'pagos.metodo': '`efectivo`, `tarjeta`, `transferencia` u `otro`.',
          'pagos.monto': 'Lo que se abona a la cuenta con este pago, en pesos.',
          'pagos.referencia': 'Número de aprobación del datáfono o de la transferencia. Opcional.',
          'pagos.recibido':
            'Solo en efectivo: el billete que entrega el cliente, para calcular el cambio. Debe ser mayor o igual que `monto`.',
          clienteId: 'Cliente a cuyo nombre se factura. Opcional.',
        },
      }),
      respuestas: {
        200: respuesta('Pedido cobrado.', {
          pedido: PEDIDO_PAGADO,
          cambio: '30000.00',
          advertencias: [],
        }),
      },
      errores: ['400', '404', '409', '422'],
    }),
  },

  '/pedidos/{id}/anular': {
    post: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Anular un pedido',
      roles: [...ANULAN],
      descripcion: `
Anula un pedido abierto o cobrado. Exige un **motivo** y queda en la **auditoría**.

**Quién anula**
- El supervisor, el administrador y el dueño, ellos mismos.
- En un supermercado (SuperZenda), también el **cajero**, con la autorización de un
  supervisor, administrador o dueño: envía \`supervisorId\` y su \`pin\` (ver
  \`GET /autorizaciones/quienes-autorizan\`). Sin ellos, 422 \`PIN_REQUERIDO\`; con un PIN
  equivocado, 422 \`PIN_INCORRECTO\` (tras 5 seguidos se bloquea: 423 \`PIN_BLOQUEADO\`).
  Quién autorizó queda en la auditoría.
- En un restaurante el cajero no anula (403).

**Qué pasa al anular**
- La mesa queda **libre** (si el pedido la ocupaba).
- Si estaba cobrado: sus pagos **salen del resumen de caja** y el inventario descontado
  **se devuelve**.
- Un pedido cobrado solo se anula mientras su **turno de caja siga abierto**, para no
  alterar un arqueo ya cerrado (si no, 409 \`TURNO_CERRADO\`).
- Una venta con **devoluciones** ya no se anula (409 \`VENTA_CON_DEVOLUCIONES\`): lo que queda
  se devuelve con \`POST /devoluciones\`.

📡 Avisa en tiempo real: \`pedido:anulado\` y \`mesa:estado\`.`,
      parametros: idPedido,
      cuerpo: cuerpo(esquemaAnular, {
        ejemplo: { motivo: 'El cliente se fue sin pedir' },
        descripciones: {
          motivo: 'Por qué se anula. Queda en la auditoría.',
          supervisorId: 'Solo si anula un cajero (SuperZenda): quién autoriza.',
          pin: 'Solo si anula un cajero (SuperZenda): el PIN de quien autoriza.',
        },
      }),
      respuestas: {
        200: respuesta('Pedido anulado.', {
          ...PEDIDO,
          estado: 'anulado',
          cerradoEn: '2026-10-26T22:20:00.000Z',
          mesa: { ...PEDIDO.mesa, estado: 'libre' },
        }),
      },
      errores: ['400', '403', '404', '409', '422', '423'],
    }),
  },

  '/pedidos/{id}/domicilio': {
    patch: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Corregir los datos de un domicilio',
      roles: [...COBRAN],
      descripcion: `
Corrige a quién y a dónde se lleva, la forma de pago, con cuánto paga, la ubicación y el
**valor del domicilio** (se ajusta si es lejos). Envía solo lo que cambia; \`null\` en
\`indicaciones\`, \`pagaCon\` o \`ubicacionUrl\` los borra.

**Reglas**
- Solo domicilios (si no, 409 \`NO_ES_DOMICILIO\`), sin anular ni entregar (409).
- \`valorDomicilio\` cambia el total: solo antes de cobrar (si no, 409 \`PEDIDO_CERRADO\`).
- \`formaPago\` cambia solo antes de que salga (409 \`DOMICILIO_DESPACHADO\`), y uno ya cobrado
  no pasa a contra entrega (409 \`DOMICILIO_YA_PAGADO\`). Al pasar a \`anticipado\` se borra
  \`pagaCon\`; enviarlo con \`anticipado\` da 422 \`PAGA_CON_SOLO_CONTRA_ENTREGA\`.

📡 Avisa en tiempo real con \`pedido:actualizado\`.`,
      parametros: idPedido,
      cuerpo: cuerpo(esquemaActualizarDomicilio, {
        ejemplo: { valorDomicilio: 5000, indicaciones: 'Portería del conjunto, torre 3' },
      }),
      respuestas: {
        200: respuesta('Domicilio actualizado.', {
          ...PEDIDO_DOMICILIO,
          valorDomicilio: '5000',
          subtotal: '30925.92',
          total: '33000',
        }),
      },
      errores: ['400', '404', '409'],
    }),
  },

  '/pedidos/{id}/despachar': {
    post: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Despachar un domicilio con un domiciliario',
      roles: [...COBRAN],
      descripcion: `
El domicilio sale del local con el domiciliario: queda la hora (\`entrega.despachadoEn\`) y
quién lo lleva. Sus platos quedan \`entregado\` y la comanda sale del tablero de cocina.

**Reglas**
- Domicilio sin anular, sin entregar y que no haya salido (409), con productos (409
  \`PEDIDO_VACIO\`).
- **Solo sale cuando la cocina lo tiene listo:** enviado a cocina (si no, 409
  \`DOMICILIO_SIN_ENVIAR\`) y sin platos pendientes ni en preparación (si no, 409
  \`DOMICILIO_EN_PREPARACION\`).
- El domiciliario debe existir (404) y estar activo (409 \`DOMICILIARIO_INACTIVO\`).
- **Pago anticipado:** solo sale cobrado (409 \`DOMICILIO_SIN_PAGAR\`). **Contra entrega:** sale
  sin cobrar; el domiciliario cobra al entregar.
- Si el domiciliario tiene acceso a Zenda, el domicilio le aparece en vivo en su celular.

📡 Avisa en tiempo real con \`pedido:actualizado\`.`,
      parametros: idPedido,
      cuerpo: cuerpo(esquemaDespachar, { ejemplo: { domiciliarioId: ID.domiciliario } }),
      respuestas: {
        200: respuesta('Domicilio en camino.', {
          ...PEDIDO_DOMICILIO,
          entrega: {
            ...PEDIDO_DOMICILIO.entrega,
            domiciliarioId: ID.domiciliario,
            despachadoEn: '2026-10-26T22:40:00.000Z',
            domiciliario: { id: ID.domiciliario, nombre: 'Pedro Gómez', telefono: '3001234567' },
          },
        }),
      },
      errores: ['400', '404', '409'],
    }),
  },

  '/pedidos/{id}/entregar': {
    post: operacion({
      etiqueta: 'Pedidos',
      resumen: 'Marcar entregado un pedido',
      roles: [...COBRAN, 'domiciliario'],
      descripcion: `
- **Domicilio:** el cliente lo recibió (\`entrega.entregadoEn\`). Debe haber salido antes con un
  domiciliario (si no, 409 \`DOMICILIO_SIN_DESPACHAR\`). Lo marca la caja o el domiciliario
  que lo lleva (otro domiciliario: 404). De pago anticipado, termina aquí; contra entrega y
  sin cobrar, queda **por liquidar** hasta que la caja reciba el dinero
  (\`POST /domiciliarios/{id}/liquidar\`).
- **Mostrador:** el cliente lo recogió; lo que quedara en la cocina sale con él.
- **Mesa:** solo uno **cobrado que no fue a la cocina** ("No va a cocina": por ejemplo, unas
  gaseosas). Se entrega todo y la mesa queda **libre**. Si no se ha cobrado o ya fue a la
  cocina, no aplica (409 \`ENTREGA_EN_MESA\`): el mesero marca cada plato como entregado.

Sin cuerpo.

📡 Avisa en tiempo real con \`pedido:actualizado\` y, si es de mesa, \`mesa:estado\`.`,
      parametros: idPedido,
      respuestas: {
        200: respuesta('Pedido entregado.', {
          ...PEDIDO_DOMICILIO,
          estado: 'pagado',
          entrega: {
            ...PEDIDO_DOMICILIO.entrega,
            despachadoEn: '2026-10-26T22:40:00.000Z',
            entregadoEn: '2026-10-26T23:05:00.000Z',
          },
        }),
      },
      errores: ['400', '404', '409'],
    }),
  },
};
