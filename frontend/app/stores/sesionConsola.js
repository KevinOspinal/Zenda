// @ts-check
// Sesión de la consola de Zenda: ingresar con una cuenta de Zenda, mantener la sesión viva,
// recuperarla al recargar la página y salir. Es aparte de la sesión del negocio
// (stores/sesion.js): una no abre la otra, y cerrar una no cierra la otra.
//
// Dónde se guarda cada cosa:
// - Token de acceso (dura 15 min): solo en memoria.
// - Refresh token: solo en esta pestaña (sessionStorage). Recargar la página conserva la
//   sesión; cerrar la pestaña la termina. Una cuenta de Zenda maneja todos los negocios: no se
//   deja abierta en el navegador.
// - La sesión dura unas horas desde el ingreso (`sesionHasta`); renovar el token no la alarga.
//
// Como en el negocio, un refresh token se usa UNA sola vez: todas las renovaciones simultáneas
// comparten una misma promesa (si no, el backend lo toma como robado y cierra las sesiones).

/** @typedef {{ id: string, nombre: string, email: string, ultimoIngreso?: string | null }} CuentaZenda */
/**
 * Respuesta del ingreso y de la renovación.
 * @typedef {{ tokenAcceso: string, refreshToken: string, expiraEnSegundos: number,
 *   sesionHasta: string, cuenta: CuentaZenda }} RespuestaSesionConsola
 */

/** Segundos antes del vencimiento del token en que se renueva solo. */
const RENOVAR_ANTES_SEGUNDOS = 60;

export const useSesionConsolaStore = defineStore('sesionConsola', () => {
  const tokenAcceso = ref(/** @type {string | null} */ (null));
  const cuenta = ref(/** @type {CuentaZenda | null} */ (null));
  /** nueva: aún no se intentó recuperar · activa · cerrada. */
  const estado = ref(/** @type {'nueva' | 'activa' | 'cerrada'} */ ('nueva'));
  /** Por qué terminó la sesión sin que la persona saliera, para avisarle en el ingreso. */
  const motivoCierre = ref('');

  const refreshToken = useSessionStorage(
    'zenda:consola:refresh-token',
    /** @type {string | null} */ (null),
  );
  /**
   * Cuándo termina la sesión (ISO 8601): después hay que ingresar de nuevo. Se guarda en la
   * pestaña para que, al recargar, el ingreso diga por qué terminó.
   */
  const sesionHasta = useSessionStorage(
    'zenda:consola:sesion-hasta',
    /** @type {string | null} */ (null),
  );

  const activa = computed(
    () => estado.value === 'activa' && Boolean(tokenAcceso.value) && Boolean(cuenta.value),
  );

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let temporizadorRenovacion;
  /** @type {Promise<void> | null} */
  let renovacionEnCurso = null;

  // ───────────────────────────── Funciones internas ─────────────────────────────

  /**
   * Guarda una sesión que entregó el API y programa su renovación.
   * @param {RespuestaSesionConsola} respuesta
   */
  function guardar(respuesta) {
    tokenAcceso.value = respuesta.tokenAcceso;
    refreshToken.value = respuesta.refreshToken;
    sesionHasta.value = respuesta.sesionHasta;
    cuenta.value = respuesta.cuenta;
    programarRenovacion(respuesta.expiraEnSegundos);
  }

  /**
   * Renueva el token un minuto antes de que venza. Cuando la sesión llega a su fin, la
   * renovación falla y la sesión se cierra con su motivo.
   * @param {number} expiraEnSegundos
   */
  function programarRenovacion(expiraEnSegundos) {
    clearTimeout(temporizadorRenovacion);
    const espera = Math.max(expiraEnSegundos - RENOVAR_ANTES_SEGUNDOS, 5) * 1000;
    temporizadorRenovacion = setTimeout(() => renovar().catch(() => {}), espera);
  }

  /**
   * Borra la sesión de la pestaña.
   * @param {string} [motivo] Mensaje para el ingreso si la sesión terminó sola.
   */
  function limpiar(motivo = '') {
    clearTimeout(temporizadorRenovacion);
    tokenAcceso.value = null;
    cuenta.value = null;
    sesionHasta.value = null;
    refreshToken.value = null;
    estado.value = 'cerrada';
    motivoCierre.value = motivo;
  }

  // ───────────────────────────── Acciones ─────────────────────────────

  /**
   * Ingresa con el correo y la contraseña de la cuenta de Zenda.
   * @param {{ email: string, password: string }} credenciales
   * @throws {ErrorApi}
   */
  async function ingresar({ email, password }) {
    guardar(
      await peticionAlApi('/plataforma/auth/login', {
        metodo: 'POST',
        cuerpo: { email, password },
      }),
    );
    estado.value = 'activa';
    motivoCierre.value = '';
  }

  /**
   * Renueva el token de acceso con el refresh token. Si ya hay una renovación en curso,
   * devuelve esa misma.
   * @returns {Promise<void>}
   * @throws {ErrorApi}
   */
  function renovar() {
    if (renovacionEnCurso) return renovacionEnCurso;

    renovacionEnCurso = (async () => {
      try {
        if (!refreshToken.value) {
          throw new ErrorApi({
            status: 401,
            codigo: 'REFRESH_INVALIDO',
            mensaje: MENSAJES_CONSOLA.SESION_TERMINADA,
          });
        }
        guardar(
          await peticionAlApi('/plataforma/auth/refresh', {
            metodo: 'POST',
            cuerpo: { refreshToken: refreshToken.value },
          }),
        );
      } catch (error) {
        // El backend rechazó la renovación (4xx, menos "demasiados intentos"): la sesión
        // terminó. Sin conexión o con un error del servidor, se conserva para reintentar.
        if (error instanceof ErrorApi && error.status >= 400 && error.status < 500) {
          if (error.status !== 429) limpiar(motivoDelCierreDeConsola(sesionHasta.value));
        }
        throw error;
      } finally {
        renovacionEnCurso = null;
      }
    })();
    return renovacionEnCurso;
  }

  /**
   * Recupera la sesión de la pestaña al recargar la página. Se ejecuta una sola vez, salvo
   * que se pida `reintentar` (por ejemplo, después de un error de conexión).
   * @param {{ reintentar?: boolean }} [opciones]
   * @returns {Promise<boolean>} true si quedó una sesión activa.
   */
  async function restaurar({ reintentar = false } = {}) {
    if (estado.value !== 'nueva' && !reintentar) return activa.value;
    if (!refreshToken.value) {
      estado.value = 'cerrada';
      return false;
    }
    try {
      await renovar();
      estado.value = 'activa';
      motivoCierre.value = '';
      return true;
    } catch (error) {
      estado.value = 'cerrada';
      if (error instanceof ErrorApi && error.codigo === 'SIN_CONEXION') {
        motivoCierre.value = MENSAJE_SIN_CONEXION;
      }
      return false;
    }
  }

  /**
   * Cierra la sesión. La pantalla responde de inmediato; el aviso al backend va después y,
   * si falla, la sesión igual queda cerrada en la pestaña.
   */
  async function salir() {
    const token = refreshToken.value;
    limpiar();
    if (token) {
      await peticionAlApi('/plataforma/auth/logout', {
        metodo: 'POST',
        cuerpo: { refreshToken: token },
      }).catch(() => {});
    }
  }

  return {
    tokenAcceso,
    cuenta,
    sesionHasta,
    estado,
    motivoCierre,
    activa,
    ingresar,
    renovar,
    restaurar,
    salir,
  };
});
