// @ts-check
// Catálogo de planes de Zenda (GET /planes): los planes que se ofrecen, con su precio, su
// límite de usuarios y sus módulos, y la lista de módulos con su nombre y descripción. Lo usa
// el administrador de Zenda para registrar pagos y corregir el plan de un negocio.

/**
 * Un plan del catálogo. Los precios llegan como texto (dinero).
 * @typedef {object} PlanDeZenda
 * @property {string} clave
 * @property {string} nombre
 * @property {string | null} descripcion
 * @property {string} precioMensual
 * @property {string} precioAnual
 * @property {number | null} maxUsuarios Null = ilimitados.
 * @property {number | null} [maxCajas] SuperZenda: cajas activas que permite (null =
 *   ilimitadas). Un plan de restaurante no tiene.
 * @property {string[]} modulos
 * @property {import('~/utils/nichos.js').TipoNegocio} [tipoNegocio] De qué tipo de negocio es.
 */

/**
 * Un módulo del catálogo. `nichos`: los tipos de negocio que lo pueden tener.
 * @typedef {{ clave: string, nombre: string, descripcion: string, nichos?: string[] }} ModuloDeZenda
 */

export const usePlanesStore = defineStore('planes', () => {
  const planes = ref(/** @type {PlanDeZenda[]} */ ([]));
  const modulos = ref(/** @type {ModuloDeZenda[]} */ ([]));
  /** sin_cargar · cargando · listo · error */
  const estadoCarga = ref('sin_cargar');
  const errorCarga = ref('');

  /**
   * Trae el catálogo. Se guarda para toda la sesión; `forzar` lo vuelve a traer.
   * @param {{ forzar?: boolean }} [opciones]
   */
  async function cargar({ forzar = false } = {}) {
    if (estadoCarga.value === 'listo' && !forzar) return;
    if (estadoCarga.value !== 'listo') estadoCarga.value = 'cargando';
    try {
      const catalogo = await useApi().get('/planes');
      planes.value = catalogo.planes;
      modulos.value = catalogo.modulos;
      estadoCarga.value = 'listo';
      errorCarga.value = '';
    } catch (error) {
      errorCarga.value = error instanceof Error ? error.message : MENSAJE_ERROR_GENERICO;
      if (estadoCarga.value !== 'listo') estadoCarga.value = 'error';
    }
  }

  return { planes, modulos, estadoCarga, errorCarga, cargar };
});
