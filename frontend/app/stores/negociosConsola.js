// @ts-check
// Negocios de la consola de Zenda (GET /plataforma/negocios): todos, con su plan, su estado y
// cuántos usuarios usan. Se guardan mientras dure la sesión de la consola para que volver de
// la ficha de un negocio a la lista sea inmediato; al entrar a la lista se ponen al día.
// La búsqueda y los filtros por tipo (Zenda o SuperZenda) y por estado se hacen aquí, sin
// volver a pedirlos (ver filtrarNegocios en utils/consola.js): son decenas, no miles. También
// se guardan, para que al volver de una ficha la lista siga como estaba.

/** @typedef {import('~/utils/consola.js').NegocioDeLaConsola} NegocioDeLaConsola */

export const useNegociosConsolaStore = defineStore('negociosConsola', () => {
  const negocios = ref(/** @type {NegocioDeLaConsola[]} */ ([]));
  /** sin_cargar · cargando · listo · error */
  const estadoCarga = ref('sin_cargar');
  const errorCarga = ref('');
  /** El tipo de negocio elegido, o null para ver los dos. */
  const filtroTipo = ref(/** @type {import('~/utils/nichos.js').TipoNegocio | null} */ (null));
  /** El estado elegido en los contadores, o null para ver todos. */
  const filtroEstado = ref(/** @type {string | null} */ (null));
  const busqueda = ref('');

  /** Los del tipo elegido: sobre ellos cuentan los contadores por estado. */
  const delTipo = computed(() => negociosDelNicho(negocios.value, filtroTipo.value));
  const visibles = computed(() =>
    filtrarNegocios(negocios.value, {
      tipo: filtroTipo.value,
      estado: filtroEstado.value,
      busqueda: busqueda.value,
    }),
  );
  const conteo = computed(() => conteoDeNegociosPorEstado(delTipo.value));

  /** Quita los filtros y la búsqueda. */
  function verTodos() {
    filtroTipo.value = null;
    filtroEstado.value = null;
    busqueda.value = '';
  }

  /** Trae todos los negocios. Si ya se veían, los pone al día sin volver al skeleton. */
  async function cargar() {
    if (estadoCarga.value !== 'listo') estadoCarga.value = 'cargando';
    try {
      const respuesta = await useApiConsola().get('/plataforma/negocios');
      negocios.value = respuesta.negocios;
      estadoCarga.value = 'listo';
      errorCarga.value = '';
    } catch (error) {
      errorCarga.value = error instanceof Error ? error.message : MENSAJE_ERROR_GENERICO;
      if (estadoCarga.value !== 'listo') estadoCarga.value = 'error';
    }
  }

  /**
   * Pone al día un negocio con su ficha (después de un pago o de un cambio en su plan), o lo
   * agrega si es nuevo.
   * @param {NegocioDeLaConsola & { duenos?: unknown, historialDelPlan?: unknown }} ficha
   */
  function actualizar(ficha) {
    // La lista no guarda lo que solo muestra la ficha (sus dueños y su historia).
    const negocio = { ...ficha };
    delete negocio.duenos;
    delete negocio.historialDelPlan;
    const indice = negocios.value.findIndex((negocio) => negocio.id === ficha.id);
    negocios.value =
      indice === -1
        ? [...negocios.value, negocio]
        : negocios.value.map((otro) => (otro.id === negocio.id ? negocio : otro));
  }

  // Al cerrar la sesión de la consola no queda nada de ella en memoria.
  const consola = useSesionConsolaStore();
  watch(
    () => consola.activa,
    (activa) => {
      if (activa) return;
      negocios.value = [];
      estadoCarga.value = 'sin_cargar';
      verTodos();
    },
  );

  return {
    negocios,
    estadoCarga,
    errorCarga,
    filtroTipo,
    filtroEstado,
    busqueda,
    delTipo,
    visibles,
    conteo,
    cargar,
    actualizar,
    verTodos,
  };
});
