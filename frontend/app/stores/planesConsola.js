// @ts-check
// Planes de la consola de Zenda (GET /plataforma/planes): todos, también los archivados, con
// cuántos negocios tiene cada uno, y los módulos que se les pueden poner. Los usan la pantalla
// de planes (que los crea y los edita) y los formularios del plan de un negocio en su ficha
// (solo los que se ofrecen).

/**
 * Un plan como lo ve la consola. Los precios llegan como texto (dinero).
 * @typedef {import('~/stores/planes.js').PlanDeZenda & {
 *   archivado: boolean, orden: number, negocios: number,
 *   creadoEn: string, actualizadoEn: string }} PlanDeLaConsola
 */

export const usePlanesConsolaStore = defineStore('planesConsola', () => {
  const planes = ref(/** @type {PlanDeLaConsola[]} */ ([]));
  const modulos = ref(/** @type {import('~/stores/planes.js').ModuloDeZenda[]} */ ([]));
  /** sin_cargar · cargando · listo · error */
  const estadoCarga = ref('sin_cargar');
  const errorCarga = ref('');

  /** Los que se pueden asignar a un negocio, en su orden. */
  const ofrecidos = computed(() => planes.value.filter((plan) => !plan.archivado));
  const archivados = computed(() => planes.value.filter((plan) => plan.archivado));

  /**
   * Trae los planes. Se guardan para toda la sesión; `forzar` los vuelve a traer.
   * @param {{ forzar?: boolean }} [opciones]
   */
  async function cargar({ forzar = false } = {}) {
    if (estadoCarga.value === 'listo' && !forzar) return;
    if (estadoCarga.value !== 'listo') estadoCarga.value = 'cargando';
    try {
      const respuesta = await useApiConsola().get('/plataforma/planes');
      planes.value = respuesta.planes;
      modulos.value = respuesta.modulos;
      estadoCarga.value = 'listo';
      errorCarga.value = '';
    } catch (error) {
      errorCarga.value = error instanceof Error ? error.message : MENSAJE_ERROR_GENERICO;
      if (estadoCarga.value !== 'listo') estadoCarga.value = 'error';
    }
  }

  /**
   * Pone al día un plan que se creó o se editó, en el orden de la lista: primero los que se
   * ofrecen, por su orden y su nombre; los archivados al final.
   * @param {PlanDeLaConsola} guardado
   */
  function guardar(guardado) {
    const otros = planes.value.filter((plan) => plan.clave !== guardado.clave);
    planes.value = [...otros, guardado].sort(
      (a, b) =>
        Number(a.archivado) - Number(b.archivado) ||
        a.orden - b.orden ||
        a.nombre.localeCompare(b.nombre, 'es'),
    );
  }

  // Al cerrar la sesión de la consola no queda nada de ella en memoria.
  const consola = useSesionConsolaStore();
  watch(
    () => consola.activa,
    (activa) => {
      if (activa) return;
      planes.value = [];
      estadoCarga.value = 'sin_cargar';
    },
  );

  return { planes, modulos, estadoCarga, errorCarga, ofrecidos, archivados, cargar, guardar };
});
