// @ts-check
// Documentación de /caja.
import { esquemaParamsId } from '../../lib/esquemas.js';
import {
  esquemaAbrirCaja,
  esquemaCajaElegida,
  esquemaCerrarCaja,
  esquemaMovimientoCaja,
} from '../../modules/caja/caja.schemas.js';
import { TODOS, cuerpo, operacion, parametros, respuesta } from '../ayudantes.js';
import { ID } from '../ejemplos.js';

const MANEJAN_CAJA = /** @type {const} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
]);
const VEN_HISTORIAL = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);

/** Cómo se elige la caja en un supermercado; va en la descripción de cada ruta. */
const SOBRE_LA_CAJA = `
**En SuperZenda** el supermercado tiene varias cajas: cada equipo de caja manda la suya en
\`cajaId\` (ver \`GET /cajas\`). Sin ella responde 422 \`CAJA_REQUERIDA\`. Un **cajero** solo usa
la caja que él abrió (403 \`CAJA_DE_OTRA_PERSONA\`); el supervisor, el administrador y el dueño
pueden usar cualquiera. En un restaurante no va: tiene una sola caja.`;

const PARAMETRO_CAJA = parametros('query', esquemaCajaElegida, {
  cajaId: {
    descripcion: 'Solo en SuperZenda: la caja de este equipo.',
    ejemplo: ID.caja,
  },
});

const TURNO_ABIERTO = {
  id: ID.turno,
  tenantId: ID.negocio,
  cajaId: ID.caja,
  abiertoPorId: ID.cajero,
  cerradoPorId: null,
  abiertoEn: '2026-10-26T13:00:00.000Z',
  cerradoEn: null,
  montoInicial: '100000',
  montoContado: null,
  caja: { id: ID.caja, nombre: 'Caja 1' },
  abiertoPor: { id: ID.cajero, nombre: 'Camilo Torres' },
};

/** Un retiro: el supervisor se llevó efectivo de la caja a la caja fuerte. */
const RETIRO = {
  id: ID.movimiento,
  tipo: 'retiro',
  monto: '200000',
  motivo: null,
  creadoEn: '2026-10-26T18:30:00.000Z',
  hechoPor: { id: ID.cajero, nombre: 'Camilo Torres' },
  autorizadoPor: { id: ID.supervisor, nombre: 'Diana Ruiz' },
};

const RESUMEN = {
  ventasPorMetodo: {
    efectivo: '30000.00',
    tarjeta: '8000.00',
    transferencia: '0.00',
    otro: '0.00',
  },
  totalCobrado: '38000.00',
  totalVendido: '36000.00',
  propinas: '2000.00',
  retiros: '0.00',
  egresos: '0.00',
  aperturasDelCajon: 0,
  devoluciones: { cantidad: 0, valor: '0.00', efectivo: '0.00' },
  efectivoEsperado: '130000.00',
  pedidos: { pagados: 1, abiertos: 0, anulados: 1 },
};

const ARQUEO = { efectivoEsperado: '130000.00', montoContado: '129500.00', diferencia: '-500.00' };

const TURNO_CERRADO = {
  ...TURNO_ABIERTO,
  cerradoPorId: ID.cajero,
  cerradoEn: '2026-10-27T03:00:00.000Z',
  montoContado: '129500',
};

export const documentacionCaja = {
  '/caja/abrir': {
    post: operacion({
      etiqueta: 'Caja',
      resumen: 'Abrir la caja (iniciar turno)',
      roles: [...MANEJAN_CAJA],
      descripcion: `
Abre el turno con el efectivo de base para dar cambio. **Sin caja abierta no se pueden
tomar pedidos.**

- **Restaurante:** un solo turno abierto a la vez. Si ya hay uno, responde 409
  \`TURNO_YA_ABIERTO\`.
- **SuperZenda:** un turno abierto **por caja**, en la caja que manda el equipo (\`cajaId\`).
  La caja debe existir (404 \`CAJA_NO_ENCONTRADA\`) y estar activa (409 \`CAJA_INACTIVA\`), no
  estar abierta (409 \`TURNO_YA_ABIERTO\`, dice quién la abrió) y quien la abre no puede tener
  otra abierta (409 \`YA_TIENES_UNA_CAJA_ABIERTA\`).

📡 Avisa en tiempo real con el evento \`caja:abierta\` (con \`cajaId\` en SuperZenda).`,
      cuerpo: cuerpo(esquemaAbrirCaja, {
        ejemplo: { montoInicial: 100000, cajaId: ID.caja },
        descripciones: {
          montoInicial: 'Efectivo con el que se abre la caja, en pesos. Puede ser 0.',
          cajaId: 'Solo en SuperZenda: la caja de este equipo.',
        },
      }),
      respuestas: { 201: respuesta('Turno abierto.', TURNO_ABIERTO) },
      errores: ['400', '404', '409', '422'],
    }),
  },

  '/caja/estado': {
    get: operacion({
      etiqueta: 'Caja',
      resumen: 'Saber si la caja está abierta',
      roles: TODOS,
      descripcion: `
Dice si hay un turno de caja abierto y quién lo abrió, **sin montos**. Lo usan todos los
roles: el mesero lo necesita para saber si puede tomar pedidos (sin caja abierta, crear un
pedido responde 409 \`CAJA_CERRADA\`).
${SOBRE_LA_CAJA}

📡 Los cambios llegan en tiempo real con \`caja:abierta\` y \`caja:cerrada\`.`,
      parametros: PARAMETRO_CAJA,
      respuestas: {
        200: respuesta('Estado de la caja.', {
          abierta: true,
          turnoId: ID.turno,
          abiertoEn: '2026-10-26T13:00:00.000Z',
          cajaId: ID.caja,
          abiertoPor: { id: ID.cajero, nombre: 'Camilo Torres' },
        }),
      },
      errores: ['400', '422'],
    }),
  },

  '/caja/actual': {
    get: operacion({
      etiqueta: 'Caja',
      resumen: 'Ver el turno abierto y lo vendido hasta ahora',
      roles: [...MANEJAN_CAJA],
      descripcion: `
El turno abierto con su **resumen**:

| Campo | Significado |
|---|---|
| \`ventasPorMetodo\` | Lo cobrado con cada método de pago, propinas incluidas |
| \`totalCobrado\` | Suma de todos los pagos del turno (ventas + propinas) |
| \`totalVendido\` | Lo vendido por el negocio, **sin propinas** y menos lo que valían las devoluciones del turno (ventas netas) |
| \`propinas\` | Propinas del turno, para repartir entre los trabajadores |
| \`retiros\` · \`egresos\` | SuperZenda: efectivo que se sacó para guardarlo o con el que se pagó algo |
| \`aperturasDelCajon\` | SuperZenda: veces que se abrió el cajón sin vender |
| \`devoluciones\` | SuperZenda: productos devueltos en este turno (\`cantidad\`), lo que valían (\`valor\`) y el efectivo que salió del cajón (\`efectivo\`) |
| \`efectivoEsperado\` | Monto inicial + pagos en efectivo (con la propina en efectivo) − retiros − egresos − devoluciones en efectivo: lo que debería haber en la caja |
| \`pedidos\` | Cuántos pedidos están pagados, abiertos y anulados |

Trae también \`movimientos\`: los retiros, egresos y aperturas del cajón del turno, del más
reciente al más antiguo, con quién los hizo y quién los autorizó.

Los pagos de pedidos **anulados no cuentan**. Si no hay caja abierta, responde 404 \`SIN_TURNO_ABIERTO\`.
${SOBRE_LA_CAJA}`,
      parametros: PARAMETRO_CAJA,
      respuestas: {
        200: respuesta('Turno abierto con su resumen.', {
          ...TURNO_ABIERTO,
          resumen: RESUMEN,
          movimientos: [],
        }),
      },
      errores: ['400', '404', '422'],
    }),
  },

  '/caja/cerrar': {
    post: operacion({
      etiqueta: 'Caja',
      resumen: 'Cerrar la caja con arqueo',
      roles: [...MANEJAN_CAJA],
      descripcion: `
El cajero **cuenta el efectivo** y lo envía en \`montoContado\`. El sistema lo compara con
el efectivo esperado:

> **diferencia = contado − esperado**
> Positiva = **sobrante** · Negativa = **faltante** · Cero = caja cuadrada

**Reglas**
- No se puede cerrar si quedan **pedidos sin cobrar o anular** (409 \`PEDIDOS_ABIERTOS\`).
- El cierre queda en la **auditoría** con el arqueo, las ventas por método, los retiros y los
  egresos (en SuperZenda, también la caja).
${SOBRE_LA_CAJA}

📡 Avisa en tiempo real con el evento \`caja:cerrada\` (sin montos).`,
      cuerpo: cuerpo(esquemaCerrarCaja, {
        ejemplo: { montoContado: 129500, cajaId: ID.caja },
        descripciones: {
          montoContado: 'Efectivo contado físicamente al cerrar, en pesos.',
          cajaId: 'Solo en SuperZenda: la caja de este equipo.',
        },
      }),
      respuestas: {
        200: respuesta('Turno cerrado. En el ejemplo hay un faltante de $500.', {
          ...TURNO_CERRADO,
          resumen: RESUMEN,
          arqueo: ARQUEO,
        }),
      },
      errores: ['400', '404', '409', '422'],
    }),
  },

  '/caja/movimientos': {
    post: operacion({
      etiqueta: 'Caja',
      resumen: 'Retiro, egreso o abrir el cajón',
      roles: [...MANEJAN_CAJA],
      descripcion: `
Lo que pasa con el efectivo de una caja sin ser una venta:

| \`tipo\` | Qué es | \`monto\` | \`motivo\` |
|---|---|---|---|
| \`retiro\` | Se saca efectivo del cajón para guardarlo (por seguridad) | Obligatorio | Opcional |
| \`egreso\` | Se paga algo con el efectivo del cajón (en un restaurante, un "gasto") | Obligatorio | **Obligatorio** |
| \`apertura_cajon\` | Se abre el cajón sin vender (para dar cambio) | No va | Opcional |

- Los retiros y egresos **restan del efectivo esperado** del arqueo. No pueden ser mayores
  que el efectivo que debe haber (422 \`EFECTIVO_INSUFICIENTE\`).
- **Quién autoriza en SuperZenda:** si lo hace un supervisor, un administrador o el dueño, se
  autoriza él mismo. Si es un **cajero**, mandan \`supervisorId\` y su \`pin\` (ver
  \`POST /autorizaciones\`: mismos errores y bloqueo del PIN).
- **En un restaurante** no va \`cajaId\` ni PIN: lo registra quien está en la caja (también un
  cajero) y queda con su nombre en el cierre y en la auditoría. Si llega \`supervisorId\`,
  responde 403 \`NO_DISPONIBLE_EN_ESTE_NEGOCIO\`.
- La caja debe estar abierta (409 \`CAJA_CERRADA\`), y un cajero solo mueve el efectivo de la
  caja que él abrió (403 \`CAJA_DE_OTRA_PERSONA\`).
- Queda en la **auditoría** (\`retiro_de_caja\`, \`egreso_de_caja\` o \`abrir_cajon\`) con quién lo
  autorizó.

Para abrir el cajón, la app imprime un tiquete corto: el cajón se abre con la impresora.`,
      cuerpo: cuerpo(esquemaMovimientoCaja, {
        ejemplo: {
          cajaId: ID.caja,
          tipo: 'retiro',
          monto: '200000',
          supervisorId: ID.supervisor,
          pin: '4825',
        },
        descripciones: {
          cajaId: 'Solo en SuperZenda: la caja de este equipo.',
          tipo: 'retiro, egreso o apertura_cajon.',
          monto: 'En pesos. Los retiros y egresos lo llevan; abrir el cajón, no.',
          motivo: 'Para qué fue. Obligatorio en los egresos ("Pago del hielo").',
          supervisorId: 'Solo en SuperZenda, si lo hace un cajero: quién autoriza.',
          pin: 'El PIN de quien autoriza.',
        },
      }),
      respuestas: { 201: respuesta('Movimiento registrado.', RETIRO) },
      errores: ['400', '404', '409', '422', '423'],
    }),
  },

  '/caja/turnos': {
    get: operacion({
      etiqueta: 'Caja',
      resumen: 'Historial de turnos',
      roles: [...VEN_HISTORIAL],
      modulo: 'historial_caja',
      descripcion:
        'Los últimos 50 turnos, del más reciente al más antiguo, con su caja (SuperZenda), quién abrió y quién cerró.',
      respuestas: {
        200: respuesta('Lista de turnos.', [
          {
            ...TURNO_CERRADO,
            abiertoPor: { id: ID.cajero, nombre: 'Camilo Torres' },
            cerradoPor: { id: ID.cajero, nombre: 'Camilo Torres' },
          },
        ]),
      },
    }),
  },

  '/caja/turnos/{id}': {
    get: operacion({
      etiqueta: 'Caja',
      resumen: 'Ver un turno con su arqueo',
      roles: [...VEN_HISTORIAL],
      modulo: 'historial_caja',
      descripcion:
        'Un turno con su resumen de ventas, sus retiros, egresos y aperturas del cajón (`movimientos`) y, si ya se cerró, su arqueo (`arqueo` es `null` si sigue abierto).',
      parametros: parametros('path', esquemaParamsId, {
        id: { descripcion: 'Id del turno.', ejemplo: ID.turno },
      }),
      respuestas: {
        200: respuesta('El turno.', {
          ...TURNO_CERRADO,
          resumen: RESUMEN,
          arqueo: ARQUEO,
          movimientos: [RETIRO],
        }),
      },
      errores: ['400', '404'],
    }),
  },
};
