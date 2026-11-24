// @ts-check
// Documentación de la consola de Zenda (/plataforma): el ingreso de las cuentas de Zenda y los
// negocios.
import { esquemaRefreshToken } from '../../modules/auth/auth.schemas.js';
import { esquemaLoginConsola } from '../../modules/consola/auth.routes.js';
import {
  esquemaCrearNegocio,
  esquemaFiltrosNegocios,
  esquemaIdNegocio,
} from '../../modules/consola/negocios.schemas.js';
import {
  esquemaAjusteSuscripcion,
  esquemaPagoSuscripcion,
} from '../../modules/negocios/negocios.schemas.js';
import { cuerpo, operacionDeConsola, parametros, respuesta } from '../ayudantes.js';
import { ID, TOKEN_EJEMPLO } from '../ejemplos.js';
import { EXPLICACION_SUSCRIPCION, PLAN_RESTAURANTE, SUSCRIPCION_AL_DIA } from './negocios.js';

/** Id de ejemplo de una cuenta de Zenda. */
export const ID_CUENTA_ZENDA = '2c4e6a80-1b3d-4f5a-8c7e-9d0b1a2c3e4f';

/** La cuenta de Zenda de los ejemplos. */
export const CUENTA_ZENDA = {
  id: ID_CUENTA_ZENDA,
  nombre: 'Kevin Acevedo',
  email: 'kevin@zenda.co',
};

const SESION_CONSOLA = {
  tokenAcceso: TOKEN_EJEMPLO,
  refreshToken: 'consola.Vb3k9...',
  expiraEnSegundos: 900,
  sesionHasta: '2026-11-24T23:30:00.000Z',
  cuenta: CUENTA_ZENDA,
};

const cuerpoRefresh = cuerpo(esquemaRefreshToken, {
  ejemplo: { refreshToken: 'consola.Vb3k9...' },
  descripciones: { refreshToken: 'El que entregó el ingreso o la última renovación.' },
});

/** Un negocio en la lista de la consola. */
const NEGOCIO_EN_LA_LISTA = {
  id: ID.negocio,
  nombre: 'La Industria',
  nit: '900111222',
  ciudad: 'Cali',
  regimenImpuesto: 'responsable_inc',
  tipoNegocio: 'restaurante',
  creadoEn: '2026-10-27T01:49:59.000Z',
  facturaElectronica: true,
  suscripcion: SUSCRIPCION_AL_DIA,
  ...PLAN_RESTAURANTE,
  usuarios: { usados: 4, limite: 10 },
};

/** La ficha de un negocio. */
const FICHA_DEL_NEGOCIO = {
  ...NEGOCIO_EN_LA_LISTA,
  duenos: [{ nombre: 'Rosa Montoya', email: 'dueno@laindustria.test' }],
  historialDelPlan: [
    {
      fecha: '2026-11-19T15:02:11.000Z',
      accion: 'registrar_pago_suscripcion',
      autor: { nombre: 'Kevin Acevedo', desdeLaConsola: true },
      detalle: {
        anterior: { plan: 'restaurante', cicloPago: null, venceEl: '2026-11-19' },
        nuevo: { plan: 'restaurante', cicloPago: 'mensual', venceEl: '2026-12-19' },
        nota: 'Nequi, $120.000',
      },
    },
  ],
};

const PARAMETRO_ID = parametros('path', esquemaIdNegocio, {
  id: { descripcion: 'Id del negocio.', ejemplo: ID.negocio },
});

const EXPLICACION_FICHA = `
**La ficha** trae lo mismo que la lista, más:
- \`duenos\`: nombre y correo de los dueños activos, para contactarlos.
- \`historialDelPlan\`: la creación del negocio, sus pagos y los cambios a su plan, de lo más
  reciente a lo más antiguo (máximo 50). \`autor.desdeLaConsola\` dice si lo hizo una cuenta
  de Zenda desde la consola o alguien con cuenta en el negocio (su administrador de Zenda).
  \`detalle\` trae la suscripción de antes y la de después, y la nota del pago.`;

export const documentacionConsola = {
  '/plataforma/auth/login': {
    post: operacionDeConsola({
      etiqueta: 'Consola · Ingreso',
      resumen: 'Ingresar a la consola',
      publica: true,
      descripcion: `
Entrega el token de acceso de la **consola de Zenda**. Para usarlo en Swagger, pégalo en
**Authorize → sesionConsola** (no en \`tokenAcceso\`, que es el de los negocios).

**Cuentas aparte:** las cuentas de Zenda no son de un negocio, así que no se pide NIT. Ninguna
ruta las crea: se crean con \`node scripts/crear-cuenta-zenda.js\`. Un usuario de un negocio,
aunque sea administrador de Zenda en él, no entra aquí.

**La sesión dura 12 horas desde que ingresas** (\`sesionHasta\`; se cambia con
\`CONSOLA_SESION_HORAS\`). Renovar el token no la alarga: al cumplirse, hay que volver a
ingresar.

**Seguridad:** las mismas reglas que el ingreso de los negocios. Tras **5 intentos fallidos
seguidos** la cuenta se bloquea **15 minutos** (423), hay un límite de intentos por minuto
desde la misma IP (429), y el mensaje es el mismo si falla el correo o la contraseña.`,
      cuerpo: cuerpo(esquemaLoginConsola, {
        ejemplo: { email: 'kevin@zenda.co', password: 'tu-contraseña' },
      }),
      respuestas: {
        200: respuesta('Sesión iniciada.', SESION_CONSOLA),
        401: respuesta('Correo o contraseña incorrectos, o la cuenta está desactivada.', {
          error: { code: 'CREDENCIALES_INVALIDAS', message: 'Correo o contraseña incorrectos' },
        }),
      },
      errores: ['400', '423', '429'],
    }),
  },

  '/plataforma/auth/refresh': {
    post: operacionDeConsola({
      etiqueta: 'Consola · Ingreso',
      resumen: 'Renovar el token de acceso',
      publica: true,
      descripcion: `
Cambia un \`refreshToken\` de la consola por un token de acceso nuevo **y un refreshToken
nuevo**. El nuevo vence cuando termina la sesión (\`sesionHasta\` no cambia).

⚠️ **Cada refreshToken sirve una sola vez.** Si uno ya usado vuelve a llegar, se asume que lo
robaron y se cierran **todas** las sesiones de esa cuenta. Un refreshToken de un negocio no
sirve aquí.`,
      cuerpo: cuerpoRefresh,
      respuestas: {
        200: respuesta('Tokens nuevos.', SESION_CONSOLA),
        401: respuesta('El refreshToken no existe, ya se usó, se cerró o terminó la sesión.', {
          error: {
            code: 'REFRESH_INVALIDO',
            message: 'La sesión no es válida; inicie sesión de nuevo',
          },
        }),
      },
      errores: ['400', '429'],
    }),
  },

  '/plataforma/auth/logout': {
    post: operacionDeConsola({
      etiqueta: 'Consola · Ingreso',
      resumen: 'Cerrar sesión',
      publica: true,
      descripcion: `
Revoca el \`refreshToken\`: ya no servirá para renovar. El token de acceso en uso vence solo
en máximo 15 minutos. Cerrar una sesión ya cerrada no es un error.`,
      cuerpo: cuerpoRefresh,
      respuestas: { 204: respuesta('Sesión cerrada.') },
      errores: ['400'],
    }),
  },

  '/plataforma/auth/yo': {
    get: operacionDeConsola({
      etiqueta: 'Consola · Ingreso',
      resumen: 'La cuenta de Zenda de la sesión',
      descripcion: `
Datos de la cuenta autenticada. Si la cuenta se desactiva, su sesión deja de servir en la
siguiente petición (responde 401), sin esperar a que venza el token.`,
      respuestas: {
        200: respuesta('La cuenta.', {
          cuenta: { ...CUENTA_ZENDA, ultimoIngreso: '2026-11-24T11:30:00.000Z' },
        }),
      },
    }),
  },

  '/plataforma/negocios': {
    get: operacionDeConsola({
      etiqueta: 'Consola · Negocios',
      resumen: 'Todos los negocios con su plan y su estado',
      descripcion: `
Todos los negocios que usan Zenda. Van primero los que vencen antes, para ver a quién cobrarle.

Cada uno trae su plan y su estado (\`suscripcion\`), sus módulos activos (\`modulos\`), su
límite (\`maxUsuarios\`) y cuántos usuarios usa de él (\`usuarios.usados\`: los activos con
rol dueño, administrador, cajero o mesero).

**Filtros**
- \`buscar\`: parte del nombre (sin importar mayúsculas) o el inicio del NIT.
- \`estado\`: \`prueba\`, \`al_dia\`, \`por_vencer\`, \`vencida\` o \`suspendida\`.

La consola no ve la operación de los negocios (pedidos, ventas, clientes) ni su configuración.
${EXPLICACION_SUSCRIPCION}`,
      parametros: parametros('query', esquemaFiltrosNegocios, {
        buscar: { descripcion: 'Parte del nombre o inicio del NIT.', ejemplo: 'industria' },
        estado: { descripcion: 'Solo los negocios en ese estado.', ejemplo: 'por_vencer' },
      }),
      respuestas: {
        200: respuesta('Los negocios.', { negocios: [NEGOCIO_EN_LA_LISTA] }),
      },
      errores: ['400'],
    }),
    post: operacionDeConsola({
      etiqueta: 'Consola · Negocios',
      resumen: 'Crear un negocio con su dueño',
      descripcion: `
Crea el negocio con la cuenta de su **dueño**, que entra con ese correo y esa contraseña (la
puede cambiar desde su perfil).

**Tipo de negocio** (\`tipoNegocio\`): \`restaurante\` (Zenda, por defecto) o \`supermercado\`
(SuperZenda). No se cambia después: decide su marca, sus pantallas, sus módulos y los planes
que puede tener. Un supermercado no tiene mesas, cocina, meseros ni propina.

Empieza con **1 mes de prueba** del plan elegido (\`plan\`, de su tipo). Por defecto,
\`restaurante\` para un restaurante y \`super\` para un supermercado.

No depende de \`REGISTRO_HABILITADO\`: es Zenda quien lo crea, por ejemplo al cerrar una venta.
Queda en la auditoría del negocio (\`crear_negocio\`) y en el historial de la consola.

**Errores:** 409 \`NIT_YA_REGISTRADO\` si el NIT ya existe; 422 \`PLAN_NO_EXISTE\` si el plan
no existe o está archivado; 422 \`PLAN_DE_OTRO_TIPO\` si el plan es del otro tipo de negocio.`,
      cuerpo: cuerpo(esquemaCrearNegocio, {
        ejemplo: {
          negocio: { nombre: 'La Fonda', nit: '901234567', ciudad: 'Medellín' },
          dueno: { nombre: 'Marta Gómez', email: 'marta@lafonda.co', contrasena: 'Fonda-2026' },
          plan: 'esencial',
        },
        descripciones: {
          'negocio.nit': 'Solo dígitos, sin puntos ni dígito de verificación. Es el del ingreso.',
          'negocio.regimenImpuesto':
            'Qué impuesto cobra; por defecto `responsable_inc` (impuesto al consumo).',
          'dueno.contrasena': 'Mínimo 8 caracteres, con letras y números.',
          tipoNegocio:
            '`restaurante` (Zenda) o `supermercado` (SuperZenda). Por defecto, `restaurante`.',
          plan: 'El plan de su tipo que prueba el primer mes. Por defecto, `restaurante` o `super`.',
        },
      }),
      respuestas: {
        201: respuesta('La ficha del negocio nuevo.', {
          ...FICHA_DEL_NEGOCIO,
          id: 'f0e1d2c3-b4a5-4697-8879-6a5b4c3d2e1f',
          nombre: 'La Fonda',
          nit: '901234567',
          ciudad: 'Medellín',
          suscripcion: {
            ...SUSCRIPCION_AL_DIA,
            plan: 'esencial',
            nombrePlan: 'Esencial',
            enPrueba: true,
            cicloPago: null,
            precio: '70000',
            estado: 'prueba',
          },
          modulos: [],
          maxUsuarios: 3,
          usuarios: { usados: 1, limite: 3 },
          duenos: [{ nombre: 'Marta Gómez', email: 'marta@lafonda.co' }],
          historialDelPlan: [
            {
              fecha: '2026-11-24T14:00:00.000Z',
              accion: 'crear_negocio',
              autor: { nombre: 'Kevin Acevedo', desdeLaConsola: true },
              detalle: { nombre: 'La Fonda', nit: '901234567', plan: 'esencial' },
            },
          ],
        }),
      },
      errores: ['400', '409', '422'],
    }),
  },

  '/plataforma/negocios/{id}': {
    get: operacionDeConsola({
      etiqueta: 'Consola · Negocios',
      resumen: 'La ficha de un negocio',
      descripcion: EXPLICACION_FICHA,
      parametros: PARAMETRO_ID,
      respuestas: { 200: respuesta('La ficha.', FICHA_DEL_NEGOCIO) },
      errores: ['400', '404'],
    }),
  },

  '/plataforma/negocios/{id}/pagos': {
    post: operacionDeConsola({
      etiqueta: 'Consola · Negocios',
      resumen: 'Registrar un pago del negocio',
      descripcion: `
Igual que \`POST /negocios/actual/suscripcion/pagos\`, pero para cualquier negocio y sin entrar
a él: el último día pagado se corre 1 mes o 1 año, sale de la prueba y, si estaba suspendido,
se reactiva.

Queda en la auditoría del negocio a nombre de tu cuenta de Zenda y en el historial de la
consola. Responde con la ficha.

📡 El negocio lo recibe en vivo con \`negocio:plan\`.`,
      parametros: PARAMETRO_ID,
      cuerpo: cuerpo(esquemaPagoSuscripcion, {
        ejemplo: { plan: 'restaurante', cicloPago: 'mensual', nota: 'Nequi, $120.000' },
      }),
      respuestas: { 200: respuesta('La ficha, con el pago registrado.', FICHA_DEL_NEGOCIO) },
      errores: ['400', '404', '422'],
    }),
  },

  '/plataforma/negocios/{id}/suscripcion': {
    patch: operacionDeConsola({
      etiqueta: 'Consola · Negocios',
      resumen: 'Corregir la suscripción y armar el plan personalizado',
      descripcion: `
Igual que \`PATCH /negocios/actual/suscripcion\` (las mismas reglas), pero para cualquier
negocio: plan, prueba, ciclo, fecha, suspensión, módulos, límite de usuarios y precio acordado.
Envía solo lo que cambia.

Queda en la auditoría del negocio a nombre de tu cuenta de Zenda y en el historial de la
consola. Responde con la ficha.

📡 El negocio lo recibe en vivo con \`negocio:plan\`: su app se ajusta sin volver a ingresar.`,
      parametros: PARAMETRO_ID,
      cuerpo: cuerpo(esquemaAjusteSuscripcion, {
        ejemplo: { modulos: ['domicilios', 'inventario'], maxUsuarios: 5, precioAcordado: 85000 },
      }),
      respuestas: { 200: respuesta('La ficha, con el plan como quedó.', FICHA_DEL_NEGOCIO) },
      errores: ['400', '404', '422'],
    }),
  },
};
