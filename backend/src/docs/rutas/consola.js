// @ts-check
// Documentación de la consola de Zenda (/plataforma): el ingreso de las cuentas de Zenda.
import { esquemaRefreshToken } from '../../modules/auth/auth.schemas.js';
import { esquemaLoginConsola } from '../../modules/consola/auth.routes.js';
import { cuerpo, operacionDeConsola, respuesta } from '../ayudantes.js';
import { TOKEN_EJEMPLO } from '../ejemplos.js';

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
};
