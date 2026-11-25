// @ts-check
// Conexión con el API (backend). Es el único punto por donde pasan las peticiones:
// - agrega el token de acceso de la sesión;
// - si el token venció, lo renueva (una sola vez aunque fallen varias peticiones a la vez)
//   y repite la petición;
// - convierte cualquier error en un ErrorApi con un mensaje amable (ver utils/errores.js);
// - si falla algo que hizo la persona (guardar, cobrar, enviar...), suena el error;
// - si se le pide, repite sola una acción que falló por la señal (ver utils/reintentos.js).
// Las pantallas no llaman al API directo: usan los stores, y los stores usan useApi.

/** Tiempo máximo de espera de una petición: sin límite, una red caída dejaría la pantalla esperando. */
const ESPERA_MAXIMA_MS = 15_000;

/**
 * @typedef {object} OpcionesPeticion
 * @property {'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'} [metodo]
 * @property {unknown} [cuerpo] Datos que se envían como JSON, o un archivo (Blob) tal cual.
 * @property {Record<string, unknown>} [consulta] Parámetros de la URL (?desde=...).
 * @property {string | null} [token] Token de acceso. Sin él, la petición va sin sesión.
 * @property {string} [tipoContenido] Tipo del archivo que se envía (Content-Type).
 * @property {'json' | 'blob'} [formatoRespuesta] blob: la respuesta es un archivo.
 * @property {number} [esperaMs] Espera máxima, para lo que tarda más (importar un catálogo).
 */

/**
 * Reintentos de una acción que se puede repetir sin duplicar nada (ver utils/reintentos.js).
 * @typedef {object} AjustesDeReintento
 * @property {boolean} [reintentar] Repetirla sola si falla por la conexión.
 * @property {boolean} [silencioso] Sin el sonido de error: la hace la app por su cuenta (por
 *   ejemplo, enviar las ventas guardadas sin internet), no la persona.
 * @property {(reintento: number) => void} [alReintentar] Avisa cada reintento, para mostrar
 *   "Enviando… sin señal".
 * @property {readonly string[]} [yaSeHizoSi] Códigos que, en un reintento, muestran que el
 *   intento anterior sí llegó. Entonces se devuelve YA_SE_HIZO en lugar de fallar.
 */

/**
 * Petición al API sin manejar la sesión. Es la base de useApi y del store de sesión
 * (ingresar, renovar y salir no llevan token de acceso).
 * @param {string} ruta Ruta del API, por ejemplo "/auth/login".
 * @param {OpcionesPeticion} [opciones]
 * @returns {Promise<any>}
 * @throws {ErrorApi}
 */
export async function peticionAlApi(
  ruta,
  { metodo = 'GET', cuerpo, consulta, token, tipoContenido, formatoRespuesta, esperaMs } = {},
) {
  const { apiUrl } = useRuntimeConfig().public;
  /** @type {Record<string, string>} */
  const encabezados = {};
  if (token) encabezados.Authorization = `Bearer ${token}`;
  if (tipoContenido) encabezados['Content-Type'] = tipoContenido;
  try {
    return await $fetch(ruta, {
      baseURL: apiUrl,
      method: metodo,
      body: /** @type {any} */ (cuerpo),
      query: consulta,
      headers: Object.keys(encabezados).length ? encabezados : undefined,
      ...(formatoRespuesta === 'blob' ? { responseType: /** @type {const} */ ('blob') } : {}),
      timeout: esperaMs ?? ESPERA_MAXIMA_MS,
      // Los reintentos los decide la app (por ejemplo, después de renovar el token).
      retry: 0,
    });
  } catch (error) {
    throw convertirError(error);
  }
}

/**
 * Convierte el error de $fetch en un ErrorApi.
 * @param {any} error
 * @returns {ErrorApi}
 */
function convertirError(error) {
  if (error instanceof ErrorApi) return error;

  // Sin respuesta: no hubo conexión (sin internet, servidor apagado o se agotó el tiempo).
  const respuesta = error?.response;
  if (!respuesta) return crearErrorSinConexion();

  // En un 429, el encabezado Retry-After dice cuántos segundos esperar.
  const segundos = Number(respuesta.headers?.get?.('retry-after'));
  return crearErrorApi({
    status: respuesta.status,
    cuerpo: error.data ?? respuesta._data,
    reintentarEnSegundos: Number.isFinite(segundos) && segundos > 0 ? segundos : undefined,
  });
}

/**
 * Cliente del API con la sesión del negocio.
 * @example
 * const api = useApi();
 * const mesas = await api.get('/mesas');
 * await api.post('/pedidos', { mesaId, items });
 */
export function useApi() {
  return crearCliente(useSesionStore());
}

/**
 * Cliente del API con la sesión de la consola de Zenda (rutas /plataforma). Funciona igual que
 * useApi, pero con su propia sesión: el token de un negocio no abre la consola.
 * @example
 * const negocios = await useApiConsola().get('/plataforma/negocios');
 */
export function useApiConsola() {
  return crearCliente(useSesionConsolaStore());
}

/**
 * Lo que el cliente necesita de una sesión (la del negocio o la de la consola).
 * @typedef {object} SesionDelCliente
 * @property {string | null} tokenAcceso
 * @property {() => Promise<void>} renovar Renueva el token; varias llamadas a la vez comparten
 *   una sola renovación.
 * @property {boolean} [sinConfirmar] La sesión se abrió sin internet y todavía no tiene token
 *   (ver stores/sesion.js): la primera petición la confirma.
 */

/**
 * Cliente del API con una sesión.
 * @param {SesionDelCliente} sesion
 */
function crearCliente(sesion) {
  const sonidos = useSonidos();

  /**
   * Hace la petición con el token de la sesión; si el token venció, lo renueva y la repite.
   * @param {string} ruta
   * @param {OpcionesPeticion} opciones
   * @returns {Promise<any>}
   */
  async function pedirConSesion(ruta, opciones) {
    // Abierta sin internet: primero se confirma la sesión (si sigue sin señal, falla igual que
    // la petición).
    if (!sesion.tokenAcceso && sesion.sinConfirmar) await sesion.renovar();
    const tokenUsado = sesion.tokenAcceso;
    try {
      return await peticionAlApi(ruta, { ...opciones, token: tokenUsado });
    } catch (error) {
      if (!(error instanceof ErrorApi) || error.codigo !== 'TOKEN_EXPIRADO') throw error;

      // El token venció. Si otra petición ya lo renovó mientras tanto, basta con repetir;
      // si no, se renueva (todas las renovaciones simultáneas comparten una sola).
      if (sesion.tokenAcceso === tokenUsado) await sesion.renovar();
      return peticionAlApi(ruta, { ...opciones, token: sesion.tokenAcceso });
    }
  }

  /**
   * @param {string} ruta
   * @param {OpcionesPeticion} [opciones]
   * @param {AjustesDeReintento} [ajustes]
   * @returns {Promise<any>}
   */
  async function pedir(
    ruta,
    opciones = {},
    { reintentar = false, alReintentar, yaSeHizoSi, silencioso = false } = {},
  ) {
    try {
      if (!reintentar) return await pedirConSesion(ruta, opciones);
      return await conReintentos(() => pedirConSesion(ruta, opciones), {
        alReintentar,
        yaSeHizoSi,
      });
    } catch (error) {
      // Falló algo que hizo la persona: además del mensaje en pantalla, suena el error (una
      // sola vez, después de los reintentos). Las consultas no suenan: si falla una carga, la
      // pantalla lo muestra con "Reintentar".
      if (opciones.metodo && opciones.metodo !== 'GET' && !silencioso) sonidos.error();
      throw error;
    }
  }

  return {
    /**
     * @param {string} ruta
     * @param {Record<string, unknown>} [consulta]
     */
    get: (ruta, consulta) => pedir(ruta, { consulta }),
    /**
     * @param {string} ruta
     * @param {unknown} [cuerpo]
     * @param {AjustesDeReintento} [ajustes]
     */
    post: (ruta, cuerpo, ajustes) => pedir(ruta, { metodo: 'POST', cuerpo }, ajustes),
    /**
     * @param {string} ruta
     * @param {unknown} cuerpo
     */
    patch: (ruta, cuerpo) => pedir(ruta, { metodo: 'PATCH', cuerpo }),
    /**
     * Reemplaza el registro completo (por ejemplo, un grupo de opciones con todas sus opciones).
     * @param {string} ruta
     * @param {unknown} cuerpo
     */
    put: (ruta, cuerpo) => pedir(ruta, { metodo: 'PUT', cuerpo }),
    /**
     * @param {string} ruta
     * @param {AjustesDeReintento} [ajustes]
     */
    eliminar: (ruta, ajustes) => pedir(ruta, { metodo: 'DELETE' }, ajustes),
    /**
     * Envía un archivo tal cual (por ejemplo, un Excel de productos).
     * @param {string} ruta
     * @param {Blob} archivo
     * @param {{ consulta?: Record<string, unknown>, esperaMs?: number }} [opciones]
     */
    enviarArchivo: (ruta, archivo, { consulta, esperaMs } = {}) =>
      pedir(ruta, {
        metodo: 'POST',
        cuerpo: archivo,
        consulta,
        tipoContenido: archivo.type || 'application/octet-stream',
        esperaMs,
      }),
    /**
     * Descarga un archivo (por ejemplo, el Excel del catálogo).
     * @param {string} ruta
     * @returns {Promise<Blob>}
     */
    descargar: (ruta) => pedir(ruta, { formatoRespuesta: 'blob', esperaMs: 60_000 }),
  };
}
