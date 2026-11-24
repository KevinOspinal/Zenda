// @ts-check
// Las cajas físicas del supermercado (SuperZenda): Caja 1, Caja 2... con su turno abierto (sin
// montos), y cuántas puede tener activas el plan. Las usan el equipo que elige su caja, el
// supervisor que ve cómo van todas y el administrador que las crea y desactiva.
// Se pone al día con los avisos de caja abierta y cerrada (ver plugins/02.eventos-en-vivo).

/**
 * @typedef {object} Caja
 * @property {string} id
 * @property {string} nombre
 * @property {boolean} activa
 * @property {number} orden
 * @property {{ id: string, abiertoEn: string, abiertoPor: { id: string, nombre: string } } | null} turno
 *   El turno abierto, o null si está cerrada.
 */

export const useCajasStore = defineStore('cajas', () => {
  const caja = useCajaStore();

  const lista = ref(/** @type {Caja[]} */ ([]));
  /** Cajas activas que permite el plan; null = ilimitadas. */
  const limite = ref(/** @type {number | null} */ (null));
  /** sin_cargar · cargando · listo · error */
  const estado = ref('sin_cargar');

  /** Las que se pueden usar para vender. */
  const activas = computed(() => lista.value.filter((una) => una.activa));
  /** Ya tiene todas las cajas activas que permite el plan. */
  const enElLimite = computed(() => limite.value !== null && activas.value.length >= limite.value);

  async function cargar() {
    if (estado.value !== 'listo') estado.value = 'cargando';
    try {
      const respuesta = await useApi().get('/cajas');
      lista.value = respuesta.cajas;
      limite.value = respuesta.limite;
      estado.value = 'listo';
      caja.alCargarCajas(respuesta.cajas);
    } catch {
      if (estado.value !== 'listo') estado.value = 'error';
    }
  }

  /**
   * @param {{ nombre: string }} datos
   * @returns {Promise<Caja>}
   */
  async function crear(datos) {
    const nueva = await useApi().post('/cajas', datos);
    await cargar();
    return nueva;
  }

  /**
   * Renombra, activa o desactiva una caja.
   * @param {string} id
   * @param {{ nombre?: string, activa?: boolean }} datos
   */
  async function actualizar(id, datos) {
    const actualizada = await useApi().patch(`/cajas/${id}`, datos);
    await cargar();
    return actualizada;
  }

  /** Se abrió o se cerró alguna caja: si ya se tenía la lista, se pone al día. */
  function alCambiarTurnos() {
    if (estado.value === 'listo') cargar();
  }

  return { lista, limite, estado, activas, enElLimite, cargar, crear, actualizar, alCambiarTurnos };
});
