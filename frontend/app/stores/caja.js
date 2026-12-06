// @ts-check
// La caja: si está abierta (para todos los roles, sin montos) y, para quien la maneja, el
// turno abierto con su resumen de ventas, la apertura y el cierre con arqueo.
// Se mantiene al día con los eventos caja:abierta, caja:cerrada, pedido:pagado y
// pedido:anulado (ver plugins/02.eventos-en-vivo.client.js).
// Abrir y cerrar la caja suenan al terminar bien (ver useSonidos).
//
// SuperZenda (varias cajas): cada equipo de caja dice cuál es la suya (Caja 1, Caja 2...) y
// lo recuerda, como la venta en curso. Todo lo de la caja (el turno, abrir, cerrar, vender, los
// retiros y egresos) es de esa caja, y solo se atienden los avisos en vivo de ella. Un cajero
// solo usa la caja que él abrió: si la abrió otra persona, se dice quién (deOtraPersona).
// Sin internet (S7), la caja usa el último turno que trajo en este equipo, para seguir vendiendo
// (incluso si la app se abrió sin señal).
import { guardarDato, leerDato } from '~/offline/catalogo.js';

/**
 * @typedef {object} ResumenTurno
 * @property {Record<'efectivo' | 'tarjeta' | 'transferencia' | 'otro' | 'puntos', string>} ventasPorMetodo
 * @property {string} totalCobrado Lo que entró (ventas + propinas), sin lo pagado con puntos.
 * @property {string} totalVendido Lo vendido por el negocio, sin propinas y menos lo que valían
 *   las devoluciones del turno (ventas netas).
 * @property {string} propinas
 * @property {string} [retiros] Efectivo que se sacó para guardarlo.
 * @property {string} [egresos] Efectivo con el que se pagó algo (en un restaurante, gastos).
 * @property {number} [aperturasDelCajon] Veces que se abrió el cajón sin vender.
 * @property {{ cantidad: number, valor: string, efectivo: string }} [devoluciones] SuperZenda:
 *   devoluciones hechas en esta caja durante el turno (`efectivo`: lo que salió del cajón).
 * @property {string} efectivoEsperado Monto inicial + pagos en efectivo − retiros − egresos −
 *   devoluciones en efectivo.
 * @property {{ pagados: number, abiertos: number, anulados: number }} pedidos
 */

/**
 * Un retiro, un egreso (en un restaurante, un gasto) o una apertura del cajón.
 * @typedef {object} MovimientoDeCaja
 * @property {string} id
 * @property {'retiro' | 'egreso' | 'apertura_cajon'} tipo
 * @property {string | null} monto Null al abrir el cajón.
 * @property {string | null} motivo
 * @property {string} creadoEn
 * @property {{ id: string, nombre: string }} hechoPor
 * @property {{ id: string, nombre: string }} autorizadoPor
 */

/**
 * La caja de este equipo, guardada en el dispositivo. Es de un negocio: con otro, no sirve.
 * @typedef {{ tenantId: string | null, id: string | null, nombre: string | null }} CajaGuardada
 */

/** @returns {CajaGuardada} */
const sinCajaGuardada = () => ({ tenantId: null, id: null, nombre: null });

export const useCajaStore = defineStore('caja', () => {
  const sonidos = useSonidos();
  const sesion = useSesionStore();
  /** null mientras no se sabe (por ejemplo, antes de la primera consulta). */
  const abierta = ref(/** @type {boolean | null} */ (null));
  /** Turno abierto con su resumen (solo para quien maneja la caja). */
  const turno = ref(/** @type {any} */ (null));
  /** sin_cargar · cargando · listo · error */
  const estadoTurno = ref('sin_cargar');
  const errorTurno = ref('');
  /** SuperZenda: la caja está abierta por otra persona y un cajero no la puede usar (mensaje). */
  const deOtraPersona = ref('');

  // ── La caja de este equipo (SuperZenda) ──
  const guardada = useLocalStorage('zenda:caja-del-equipo', sinCajaGuardada(), {
    mergeDefaults: true,
  });
  /** El negocio tiene varias cajas (un supermercado). */
  const conVariasCajas = computed(() => sesion.tipoNegocio === 'supermercado');
  /** La caja de este equipo, si se eligió en este negocio. */
  const cajaDelEquipo = computed(() =>
    conVariasCajas.value && guardada.value.id && guardada.value.tenantId === sesion.negocio?.id
      ? { id: guardada.value.id, nombre: guardada.value.nombre ?? '' }
      : null,
  );
  const cajaId = computed(() => cajaDelEquipo.value?.id ?? null);
  /** Falta elegir la caja de este equipo: no se puede abrir ni vender. */
  const faltaElegirCaja = computed(() => conVariasCajas.value && !cajaId.value);

  /** Olvida lo que se sabía del turno: es de otra caja. */
  function reiniciarTurno() {
    turno.value = null;
    abierta.value = null;
    deOtraPersona.value = '';
    errorTurno.value = '';
    estadoTurno.value = 'sin_cargar';
  }

  /**
   * Este equipo es esa caja (SuperZenda).
   * @param {{ id: string, nombre: string }} caja
   */
  function elegirCaja({ id, nombre }) {
    guardada.value = { tenantId: sesion.negocio?.id ?? null, id, nombre };
    reiniciarTurno();
  }

  /** Este equipo deja de ser una caja (para elegir otra). */
  function cambiarDeCaja() {
    guardada.value = sinCajaGuardada();
    reiniciarTurno();
  }

  /**
   * Pone al día la caja de este equipo con la lista de cajas (GET /cajas): su nombre, por si
   * la renombraron, y la olvida si ya no existe o la desactivaron.
   * @param {{ id: string, nombre: string, activa: boolean }[]} cajas
   */
  function alCargarCajas(cajas) {
    if (!cajaDelEquipo.value) return;
    const la = cajas.find((caja) => caja.id === cajaId.value);
    if (!la || !la.activa) return cambiarDeCaja();
    if (la.nombre !== guardada.value.nombre)
      guardada.value = { ...guardada.value, nombre: la.nombre };
  }

  /**
   * Agrega la caja de este equipo a lo que se envía (solo en un supermercado).
   * @param {Record<string, unknown>} [datos]
   */
  function conLaCaja(datos = {}) {
    return cajaId.value ? { ...datos, cajaId: cajaId.value } : datos;
  }

  /** Si la caja está abierta, sin montos (GET /caja/estado, todos los roles). */
  async function cargarEstado() {
    // Sin caja elegida no hay a cuál preguntarle.
    if (faltaElegirCaja.value) return;
    try {
      abierta.value = (await useApi().get('/caja/estado', conLaCaja())).abierta;
    } catch {
      // Sin conexión se conserva lo último que se supo; el evento en vivo lo corrige.
    }
  }

  /** Turno abierto con su resumen (GET /caja/actual). Sin turno, queda en null. */
  async function cargarTurno() {
    if (faltaElegirCaja.value) {
      reiniciarTurno();
      estadoTurno.value = 'listo';
      return;
    }
    if (estadoTurno.value !== 'listo') estadoTurno.value = 'cargando';
    try {
      turno.value = await useApi().get('/caja/actual', conLaCaja());
      abierta.value = true;
      deOtraPersona.value = '';
      estadoTurno.value = 'listo';
      errorTurno.value = '';
      recordarTurno(turno.value);
    } catch (error) {
      if (error instanceof ErrorApi && sinTurnoPara(error)) {
        estadoTurno.value = 'listo';
        recordarTurno(null);
        return;
      }
      if (esFallaPasajera(error) && (await usarTurnoGuardado())) return;
      errorTurno.value = error instanceof Error ? error.message : MENSAJE_ERROR_GENERICO;
      if (estadoTurno.value !== 'listo') estadoTurno.value = 'error';
    }
  }

  // ── El turno guardado en el equipo, para vender sin internet (SuperZenda) ──

  const claveDelTurno = () => `turno:${cajaId.value}`;

  /**
   * Guarda (o borra, con null) el turno abierto de la caja de este equipo y de quién es.
   * @param {any} abiertoAhora
   */
  function recordarTurno(abiertoAhora) {
    if (!cajaId.value || !sesion.negocio) return;
    const valor = abiertoAhora ? { turno: abiertoAhora, usuarioId: sesion.usuario?.id } : null;
    guardarDato(sesion.negocio.id, claveDelTurno(), valor).catch(() => {});
  }

  /**
   * Sin señal: el último turno abierto que se trajo en este equipo, si es de la misma persona.
   * @returns {Promise<boolean>} true si lo usó.
   */
  async function usarTurnoGuardado() {
    if (!cajaId.value || !sesion.negocio) return false;
    const guardado = await leerDato(sesion.negocio.id, claveDelTurno()).catch(() => null);
    if (!guardado?.turno || guardado.usuarioId !== sesion.usuario?.id) return false;
    turno.value = guardado.turno;
    abierta.value = true;
    deOtraPersona.value = '';
    estadoTurno.value = 'listo';
    errorTurno.value = '';
    return true;
  }

  /**
   * Respuestas del API que dicen que este equipo no tiene turno que mostrar. Devuelve true si
   * el error era uno de esos (y deja el estado como corresponde).
   * @param {ErrorApi} error
   */
  function sinTurnoPara(error) {
    switch (error.codigo) {
      case 'SIN_TURNO_ABIERTO':
        turno.value = null;
        abierta.value = false;
        deOtraPersona.value = '';
        return true;
      case 'CAJA_DE_OTRA_PERSONA':
        turno.value = null;
        abierta.value = true;
        deOtraPersona.value = error.message;
        return true;
      // La caja de este equipo ya no existe (o es de otro negocio): se elige otra.
      case 'CAJA_NO_ENCONTRADA':
      case 'CAJA_REQUERIDA':
        cambiarDeCaja();
        return true;
      default:
        return false;
    }
  }

  /**
   * Abre la caja con el efectivo inicial.
   * @param {string} montoInicial
   */
  async function abrir(montoInicial) {
    await useApi().post('/caja/abrir', conLaCaja({ montoInicial }));
    abierta.value = true;
    sonidos.cajaAbierta();
    await cargarTurno();
  }

  /**
   * Cierra la caja con el efectivo contado. Devuelve el turno cerrado con su arqueo.
   * @param {string} montoContado
   */
  async function cerrar(montoContado) {
    // Las ventas guardadas sin internet son de este turno: primero se envían, si no el arqueo
    // no cuadra (S7).
    const cajaSinConexion = useCajaSinConexionStore();
    await cajaSinConexion.cargarVentas();
    const sinEnviar = cajaSinConexion.ventas.length;
    if (sinEnviar) {
      throw new ErrorApi({
        status: 409,
        codigo: 'VENTAS_SIN_ENVIAR',
        mensaje:
          `Hay ${sinEnviar === 1 ? 'una venta guardada' : `${sinEnviar} ventas guardadas`} en ` +
          'este equipo sin enviar. Envíalas desde la caja antes de cerrarla.',
      });
    }
    const cerrado = await useApi().post('/caja/cerrar', conLaCaja({ montoContado }));
    abierta.value = false;
    turno.value = null;
    recordarTurno(null);
    sonidos.cajaCerrada();
    return cerrado;
  }

  /**
   * Registra un retiro, un egreso o la apertura del cajón (en SuperZenda, en la caja de este
   * equipo) y pone al día el resumen del turno.
   * @param {{ tipo: MovimientoDeCaja['tipo'], monto?: string, motivo?: string,
   *   supervisorId?: string, pin?: string }} datos
   * @returns {Promise<MovimientoDeCaja>}
   */
  async function registrarMovimiento(datos) {
    const movimiento = await useApi().post('/caja/movimientos', conLaCaja(datos));
    await cargarTurno();
    return movimiento;
  }

  // Eventos en vivo. En un supermercado solo cuentan los de la caja de este equipo.
  /** @param {{ cajaId?: string | null }} [datos] */
  function esDeOtraCaja(datos = {}) {
    return conVariasCajas.value && Boolean(datos.cajaId) && datos.cajaId !== cajaId.value;
  }
  /** @param {{ cajaId?: string | null }} [datos] */
  function alAbrirse(datos) {
    if (esDeOtraCaja(datos) || faltaElegirCaja.value) return;
    abierta.value = true;
    if (estadoTurno.value !== 'sin_cargar') cargarTurno();
  }
  /** @param {{ cajaId?: string | null }} [datos] */
  function alCerrarse(datos) {
    if (esDeOtraCaja(datos)) return;
    abierta.value = false;
    turno.value = null;
    deOtraPersona.value = '';
    recordarTurno(null);
  }
  /** Se cobró o se anuló un pedido: el resumen del turno cambió. */
  function alCambiarVentas() {
    if (turno.value) cargarTurno();
  }

  return {
    abierta,
    turno,
    estadoTurno,
    errorTurno,
    deOtraPersona,
    conVariasCajas,
    cajaDelEquipo,
    cajaId,
    faltaElegirCaja,
    elegirCaja,
    cambiarDeCaja,
    alCargarCajas,
    conLaCaja,
    cargarEstado,
    cargarTurno,
    abrir,
    cerrar,
    registrarMovimiento,
    alAbrirse,
    alCerrarse,
    alCambiarVentas,
  };
});
