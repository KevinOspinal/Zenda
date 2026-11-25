// @ts-check
// Sesión del usuario: ingresar, mantener la sesión viva, recuperarla al abrir la app y salir.
//
// Dónde se guarda cada cosa:
// - Token de acceso (dura 15 min): solo en memoria, nunca en el almacenamiento del navegador.
// - Refresh token (30 días, cambia en cada uso): en localStorage, para que la sesión
//   sobreviva a recargar la página o cerrar la app.
// - NIT, nombre y tipo del negocio: en localStorage, para no pedirlos en cada ingreso y para
//   que el ingreso muestre la marca del negocio (Zenda o SuperZenda, ver utils/nichos.js).
// - El perfil (usuario y negocio): en localStorage, para abrir la app sin internet (S7).
//
// Sin internet al abrir la app (solo en un supermercado, para seguir vendiendo en la caja): no
// se puede comprobar la sesión con el servidor, así que se entra con el perfil guardado y la
// sesión queda "sin confirmar" (sin token de acceso). Solo funciona en el equipo donde la
// persona ya había entrado, y solo se abre la caja rápida (ver SinInternet.vue). Al volver la
// señal se confirma: si el servidor ya no la acepta, se cierra como cualquier otra.
//
// Regla clave: un refresh token se usa UNA sola vez. Si dos renovaciones lo usaran a la vez,
// el backend lo tomaría como robado y cerraría todas las sesiones del usuario. Por eso todas
// las renovaciones simultáneas comparten una misma promesa.

import { StorageSerializers } from '@vueuse/core';

/** @typedef {import('~/utils/roles.js').Rol} Rol */
/**
 * @typedef {{ id: string, nombre: string, email: string, rol: Rol, tienePin?: boolean }} Usuario
 * `tienePin`: ya creó su PIN para autorizar en la caja (SuperZenda).
 */
/**
 * @typedef {{ id: string, nombre: string, nit: string, ciudad?: string | null,
 *   regimenImpuesto?: string, tipoNegocio?: import('~/utils/nichos.js').TipoNegocio,
 *   suscripcion?: import('~/utils/suscripcion.js').Suscripcion, modulos?: string[],
 *   maxUsuarios?: number | null, maxCajas?: number | null }} Negocio
 * `maxCajas`: cuántas cajas activas puede tener un supermercado (SuperZenda); null = ilimitadas.
 */
/**
 * El plan del negocio como llega en el evento negocio:plan (lo mismo de GET /auth/yo).
 * @typedef {{ suscripcion: import('~/utils/suscripcion.js').Suscripcion, modulos: string[],
 *   maxUsuarios: number | null, maxCajas?: number | null }} PlanDelNegocio
 */
/**
 * Respuesta del login, del refresh, del registro y del cambio de contraseña.
 * @typedef {{ tokenAcceso: string, refreshToken: string, expiraEnSegundos: number,
 *   usuario: Usuario, negocio?: Negocio }} RespuestaSesion
 */

/** Segundos antes del vencimiento del token en que se renueva solo. */
const RENOVAR_ANTES_SEGUNDOS = 60;

export const useSesionStore = defineStore('sesion', () => {
  const tokenAcceso = ref(/** @type {string | null} */ (null));
  /** Momento (milisegundos) en que vence el token de acceso. */
  const venceEn = ref(0);
  const usuario = ref(/** @type {Usuario | null} */ (null));
  const negocio = ref(/** @type {Negocio | null} */ (null));
  /** nueva: aún no se intentó recuperar · activa · cerrada. */
  const estado = ref(/** @type {'nueva' | 'activa' | 'cerrada'} */ ('nueva'));
  /** Por qué terminó la sesión sin que el usuario saliera, para avisarle en el ingreso. */
  const motivoCierre = ref('');
  /** Se abrió sin internet con el perfil guardado: falta confirmarla con el servidor. */
  const sinConfirmar = ref(false);

  const refreshToken = useLocalStorage('zenda:refresh-token', /** @type {string | null} */ (null));
  const nitRecordado = useLocalStorage('zenda:nit', '');
  const negocioRecordado = useLocalStorage('zenda:negocio', '');
  const nichoRecordado = useLocalStorage(
    'zenda:nicho',
    /** @type {import('~/utils/nichos.js').TipoNegocio} */ ('restaurante'),
  );
  const perfilGuardado = useLocalStorage(
    'zenda:perfil',
    /** @type {{ usuario: Usuario, negocio: Negocio } | null} */ (null),
    { serializer: StorageSerializers.object },
  );

  const activa = computed(
    () =>
      estado.value === 'activa' &&
      (Boolean(tokenAcceso.value) || sinConfirmar.value) &&
      Boolean(usuario.value),
  );
  const rol = computed(() => usuario.value?.rol ?? null);
  /** Módulos activos del plan del negocio (ver utils/modulos.js). */
  const modulos = computed(() => negocio.value?.modulos);
  /** Restaurante (Zenda) o supermercado (SuperZenda). Un API de antes no lo manda: restaurante. */
  const tipoNegocio = computed(() => negocio.value?.tipoNegocio ?? 'restaurante');
  /** La marca que ve el negocio: Zenda o SuperZenda. */
  const marca = computed(() => marcaDelNicho(tipoNegocio.value));
  /** Tiene lo propio de un restaurante: mesas, meseros, cocina y propina. */
  const esRestaurante = computed(() => tipoNegocio.value === 'restaurante');

  /**
   * Indica si el plan del negocio trae un módulo.
   * @param {import('~/utils/modulos.js').ClaveModulo} clave
   */
  function tiene(clave) {
    return tieneModulo(modulos.value, clave);
  }

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let temporizadorRenovacion;
  /** @type {Promise<void> | null} */
  let renovacionEnCurso = null;

  // ───────────────────────────── Funciones internas ─────────────────────────────

  /**
   * Guarda una sesión que entregó el API y programa su renovación.
   * @param {RespuestaSesion} respuesta
   */
  function guardar(respuesta) {
    tokenAcceso.value = respuesta.tokenAcceso;
    refreshToken.value = respuesta.refreshToken;
    venceEn.value = Date.now() + respuesta.expiraEnSegundos * 1000;
    usuario.value = respuesta.usuario;
    programarRenovacion(respuesta.expiraEnSegundos);
  }

  /**
   * Renueva el token un minuto antes de que venza, para que el usuario nunca vea un corte.
   * @param {number} expiraEnSegundos
   */
  function programarRenovacion(expiraEnSegundos) {
    clearTimeout(temporizadorRenovacion);
    const espera = Math.max(expiraEnSegundos - RENOVAR_ANTES_SEGUNDOS, 5) * 1000;
    // Si falla, renovar() ya cerró la sesión o la próxima petición lo intentará de nuevo.
    temporizadorRenovacion = setTimeout(() => renovar().catch(() => {}), espera);
  }

  /**
   * Guarda el negocio y lo recuerda en el dispositivo para el próximo ingreso.
   * @param {Negocio} datos
   */
  function recordarNegocio(datos) {
    negocio.value = datos;
    nitRecordado.value = datos.nit;
    negocioRecordado.value = datos.nombre;
    nichoRecordado.value = datos.tipoNegocio ?? 'restaurante';
  }

  /**
   * Trae el usuario y el negocio de la sesión. También sirve para poner al día la suscripción
   * (los avisos del plan) en un dispositivo que lleva días con la app abierta.
   */
  async function cargarPerfil() {
    const perfil = await peticionAlApi('/auth/yo', { token: tokenAcceso.value });
    usuario.value = perfil.usuario;
    recordarNegocio(perfil.negocio);
    guardarPerfil();
  }

  /** Guarda el perfil en el dispositivo, para abrir la app sin internet. */
  function guardarPerfil() {
    if (usuario.value && negocio.value) {
      perfilGuardado.value = { usuario: usuario.value, negocio: negocio.value };
    }
  }

  /**
   * Sin internet al abrir: entra con el perfil guardado si es un supermercado (la caja rápida
   * sigue vendiendo) y la persona ya había entrado en este equipo.
   * @returns {boolean} true si entró.
   */
  function entrarSinInternet() {
    const perfil = perfilGuardado.value;
    if (!refreshToken.value || !perfil || perfil.negocio.tipoNegocio !== 'supermercado') {
      return false;
    }
    usuario.value = perfil.usuario;
    negocio.value = perfil.negocio;
    sinConfirmar.value = !tokenAcceso.value;
    estado.value = 'activa';
    motivoCierre.value = '';
    return true;
  }

  /**
   * Zenda cambió el plan del negocio (evento negocio:plan o la pantalla del plan): la
   * navegación, las pantallas y los avisos se ajustan sin volver a ingresar.
   * @param {PlanDelNegocio} plan
   */
  function actualizarPlan({ suscripcion, modulos: activos, maxUsuarios, maxCajas = null }) {
    if (!negocio.value) return;
    negocio.value = { ...negocio.value, suscripcion, modulos: activos, maxUsuarios, maxCajas };
    guardarPerfil();
  }

  /**
   * Borra la sesión del dispositivo. El NIT, el negocio y su tipo recordados se conservan.
   * @param {string} [motivo] Mensaje para el ingreso si la sesión terminó sola.
   */
  function limpiar(motivo = '') {
    clearTimeout(temporizadorRenovacion);
    tokenAcceso.value = null;
    venceEn.value = 0;
    usuario.value = null;
    negocio.value = null;
    refreshToken.value = null;
    perfilGuardado.value = null;
    sinConfirmar.value = false;
    estado.value = 'cerrada';
    motivoCierre.value = motivo;
  }

  // ───────────────────────────── Acciones ─────────────────────────────

  /**
   * Ingresa con el NIT del negocio, el correo y la contraseña.
   * @param {{ nit: string, email: string, password: string }} credenciales
   * @throws {ErrorApi}
   */
  async function ingresar({ nit, email, password }) {
    const respuesta = await peticionAlApi('/auth/login', {
      metodo: 'POST',
      cuerpo: { nit, email, password },
    });
    guardar(respuesta);
    await cargarPerfil();
    estado.value = 'activa';
    motivoCierre.value = '';
  }

  /**
   * Activa la sesión que entrega el registro de un negocio nuevo (el dueño queda adentro).
   * @param {RespuestaSesion & { negocio: Negocio }} respuesta
   */
  function iniciarConRegistro(respuesta) {
    guardar(respuesta);
    recordarNegocio(respuesta.negocio);
    estado.value = 'activa';
    motivoCierre.value = '';
  }

  /**
   * Renueva el token de acceso con el refresh token.
   * Si ya hay una renovación en curso, devuelve esa misma: nunca se usa dos veces el
   * mismo refresh token.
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
            mensaje: MENSAJES_DE_ERROR.REFRESH_INVALIDO,
          });
        }
        guardar(
          await peticionAlApi('/auth/refresh', {
            metodo: 'POST',
            cuerpo: { refreshToken: refreshToken.value },
          }),
        );
        // Se había abierto sin internet: ya está confirmada. El perfil se pone al día aparte.
        if (sinConfirmar.value) {
          sinConfirmar.value = false;
          cargarPerfil().catch(() => {});
        }
      } catch (error) {
        // El backend rechazó el refresh token (4xx, menos "demasiados intentos"): la sesión
        // terminó. Si fue porque la cuenta del negocio se suspendió, el ingreso lo dice. Sin
        // conexión o con un error del servidor, la sesión se conserva.
        if (error instanceof ErrorApi && error.status >= 400 && error.status < 500) {
          if (error.status !== 429) {
            limpiar(
              error.codigo === 'CUENTA_SUSPENDIDA'
                ? MENSAJES_DE_ERROR.CUENTA_SUSPENDIDA
                : MENSAJES_DE_ERROR.REFRESH_INVALIDO,
            );
          }
        }
        throw error;
      } finally {
        renovacionEnCurso = null;
      }
    })();
    return renovacionEnCurso;
  }

  /**
   * Recupera la sesión guardada al abrir la app. Se ejecuta una sola vez, salvo que se pida
   * `reintentar` (por ejemplo, después de un error de conexión).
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
      await cargarPerfil();
      estado.value = 'activa';
      motivoCierre.value = '';
      return true;
    } catch (error) {
      // Sin conexión no se puede comprobar la sesión: en un supermercado se entra con el perfil
      // guardado; si no, se conserva para reintentar.
      if (esFallaPasajera(error) && entrarSinInternet()) return true;
      estado.value = 'cerrada';
      if (error instanceof ErrorApi && error.codigo === 'SIN_CONEXION') {
        motivoCierre.value = MENSAJE_SIN_CONEXION;
      }
      return false;
    }
  }

  /**
   * Cambia la contraseña. El backend entrega una sesión nueva y cierra las demás.
   * @param {{ contrasenaActual: string, contrasenaNueva: string }} datos
   * @throws {ErrorApi}
   */
  async function cambiarContrasena(datos) {
    guardar(await useApi().post('/auth/cambiar-contrasena', datos));
  }

  /**
   * Cierra la sesión. La pantalla responde de inmediato; el aviso al backend va después
   * y, si falla (por ejemplo, sin conexión), la sesión igual queda cerrada en el dispositivo.
   */
  async function salir() {
    const token = refreshToken.value;
    limpiar();
    if (token) {
      await peticionAlApi('/auth/logout', {
        metodo: 'POST',
        cuerpo: { refreshToken: token },
      }).catch(() => {});
    }
  }

  return {
    tokenAcceso,
    venceEn,
    usuario,
    negocio,
    estado,
    motivoCierre,
    sinConfirmar,
    nitRecordado,
    negocioRecordado,
    nichoRecordado,
    activa,
    rol,
    modulos,
    tipoNegocio,
    marca,
    esRestaurante,
    tiene,
    actualizarPlan,
    ingresar,
    iniciarConRegistro,
    renovar,
    restaurar,
    cargarPerfil,
    cambiarContrasena,
    salir,
  };
});
