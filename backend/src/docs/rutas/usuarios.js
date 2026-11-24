// @ts-check
// Documentación de /usuarios (las cuentas del negocio). Solo el administrador de Zenda.
import { esquemaParamsId } from '../../lib/esquemas.js';
import {
  esquemaActualizarUsuario,
  esquemaCrearUsuario,
  esquemaRestablecerContrasena,
} from '../../modules/usuarios/usuarios.schemas.js';
import { cuerpo, operacion, parametros, respuesta } from '../ayudantes.js';
import { ID } from '../ejemplos.js';

const SOLO_ZENDA = /** @type {const} */ (['administrador_zenda']);

const ID_EMPLEADO = 'd7e8f9a0-b1c2-4d3e-8f4a-5b6c7d8e9f00';

const EMPLEADO = {
  id: ID_EMPLEADO,
  nombre: 'Sofía Martínez',
  email: 'sofia@laindustria.test',
  rol: 'mesero',
  activo: true,
  bloqueadoHasta: null,
  creadoEn: '2026-10-27T14:00:00.000Z',
  bloqueado: false,
};

const idEmpleado = parametros('path', esquemaParamsId, {
  id: { descripcion: 'Id del empleado.', ejemplo: ID_EMPLEADO },
});

const DESCRIPCIONES = {
  nombre: 'Nombre completo del empleado.',
  email: 'Correo con el que inicia sesión. Único en el negocio; no importan las mayúsculas.',
  rol:
    '`dueno`, `administrador`, `supervisor`, `cajero`, `mesero` o `cocina`. El administrador de ' +
    'Zenda no se asigna desde aquí: lo crea el registro del negocio. Un supermercado (SuperZenda) ' +
    'no tiene meseros ni cocina, y el supervisor es solo de SuperZenda (422 `ROL_NO_DISPONIBLE`).',
  contrasena: 'Contraseña inicial: mínimo 8 caracteres, con al menos una letra y un número.',
  activo: '`false` desactiva al empleado (no puede iniciar sesión); `true` lo reactiva.',
  contrasenaNueva: 'Mínimo 8 caracteres, con al menos una letra y un número.',
};

export const documentacionUsuarios = {
  '/usuarios': {
    get: operacion({
      etiqueta: 'Usuarios',
      resumen: 'Listar los empleados',
      roles: [...SOLO_ZENDA],
      descripcion: `
Todos los usuarios del negocio: primero los activos, luego por nombre. Nunca incluye
contraseñas. Las cuentas del negocio las maneja solo el administrador de Zenda: el dueño no
ve este módulo.

\`bloqueado\` es \`true\` si el usuario está bloqueado ahora mismo por 5 intentos fallidos
de inicio de sesión (se desbloquea solo en 15 minutos o restableciendo su contraseña).`,
      respuestas: {
        200: respuesta('Lista de empleados.', [
          {
            id: ID.cajero,
            nombre: 'Camilo Torres',
            email: 'cajero@laindustria.test',
            rol: 'cajero',
            activo: true,
            bloqueadoHasta: null,
            creadoEn: '2026-10-26T12:00:00.000Z',
            bloqueado: false,
          },
          EMPLEADO,
        ]),
      },
    }),
    post: operacion({
      etiqueta: 'Usuarios',
      resumen: 'Crear un empleado',
      roles: [...SOLO_ZENDA],
      descripcion: `
Crea un empleado (o el dueño) con su rol y una contraseña inicial. Entrégale la contraseña de forma
segura y pídele que la cambie con \`POST /auth/cambiar-contrasena\`.

Si el correo ya existe en el negocio, responde 409. Queda en la **auditoría**.

**Límite de usuarios del plan:** cuentan los activos con rol dueño, administrador, supervisor,
cajero o mesero; la cocina, los domiciliarios y la cuenta de Zenda no cuentan. Si el negocio ya llegó a
su límite (\`maxUsuarios\` en \`GET /auth/yo\`), responde 422 \`LIMITE_DE_USUARIOS\`. Un
negocio que ya tiene más usuarios que su límite (por ejemplo, porque bajó de plan) los conserva,
pero no puede sumar otro hasta quedar por debajo.`,
      cuerpo: cuerpo(esquemaCrearUsuario, {
        ejemplo: {
          nombre: 'Sofía Martínez',
          email: 'sofia@laindustria.test',
          rol: 'mesero',
          contrasena: 'Temporal2026',
        },
        descripciones: DESCRIPCIONES,
      }),
      respuestas: { 201: respuesta('Empleado creado.', EMPLEADO) },
      errores: ['400', '409', '422'],
    }),
  },

  '/usuarios/{id}': {
    get: operacion({
      etiqueta: 'Usuarios',
      resumen: 'Ver un empleado',
      roles: [...SOLO_ZENDA],
      descripcion: 'Datos de un empleado (sin contraseña).',
      parametros: idEmpleado,
      respuestas: { 200: respuesta('El empleado.', EMPLEADO) },
      errores: ['400', '404'],
    }),
    patch: operacion({
      etiqueta: 'Usuarios',
      resumen: 'Editar, cambiar el rol o desactivar un empleado',
      roles: [...SOLO_ZENDA],
      descripcion: `
Envía solo lo que cambia.

- **Cambiar el rol** o **desactivar** cierra las sesiones del empleado: no sigue trabajando
  con permisos que ya no tiene (su token actual vence en máximo 15 minutos).
- Los usuarios **no se borran**: se desactivan, para conservar quién hizo cada venta.
- La **cuenta del administrador de Zenda** no se puede desactivar ni cambiar de rol (422
  \`CUENTA_ZENDA_PROTEGIDA\`).
- Al **único dueño activo** tampoco: el negocio quedaría sin dueño (422
  \`DUENO_PROTEGIDO\`). Para reemplazarlo, primero se crea el nuevo.
- **Reactivar** o pasar de cocina a un rol que cuenta para el límite de usuarios del plan
  necesita cupo (si no, 422 \`LIMITE_DE_USUARIOS\`; ver \`POST /usuarios\`).
- Los cambios quedan en la **auditoría** con el valor anterior y el nuevo.`,
      parametros: idEmpleado,
      cuerpo: cuerpo(esquemaActualizarUsuario, {
        ejemplos: {
          rol: { summary: 'Ascender a cajero', value: { rol: 'cajero' } },
          desactivar: { summary: 'Desactivar (ya no trabaja aquí)', value: { activo: false } },
          reactivar: { summary: 'Reactivar', value: { activo: true } },
        },
        descripciones: DESCRIPCIONES,
      }),
      respuestas: { 200: respuesta('Empleado actualizado.', { ...EMPLEADO, rol: 'cajero' }) },
      errores: ['400', '404', '422'],
    }),
  },

  '/usuarios/{id}/restablecer-contrasena': {
    post: operacion({
      etiqueta: 'Usuarios',
      resumen: 'Restablecer la contraseña de un empleado',
      roles: [...SOLO_ZENDA],
      descripcion: `
Para cuando un empleado olvidó su contraseña: el administrador de Zenda le asigna una nueva.

También **quita el bloqueo** por intentos fallidos y **cierra sus sesiones**. Queda en la
auditoría (sin la contraseña).`,
      parametros: idEmpleado,
      cuerpo: cuerpo(esquemaRestablecerContrasena, {
        ejemplo: { contrasenaNueva: 'Nueva2026' },
        descripciones: DESCRIPCIONES,
      }),
      respuestas: { 204: respuesta('Contraseña restablecida. Sin contenido.') },
      errores: ['400', '404'],
    }),
  },
};
