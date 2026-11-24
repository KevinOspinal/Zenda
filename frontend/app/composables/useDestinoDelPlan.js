// @ts-check
// A dónde guardan los formularios del plan de Zenda de un negocio (registrar pago, corregir,
// personalizar y suspender) y de dónde sacan el catálogo de planes:
// - En la configuración del negocio (su administrador de Zenda): el negocio de la sesión
//   (/negocios/actual/…) y el catálogo de GET /planes. Es lo que usan si nadie dice otra cosa.
// - En la ficha de la consola: ese negocio (/plataforma/negocios/:id/…), con la sesión de la
//   consola y el catálogo de la consola, solo con los planes de su tipo (Zenda o SuperZenda).
//   La ficha lo indica con proveerDestinoDelPlan. GET /planes ya llega filtrado por el tipo del
//   negocio de la sesión. Los módulos de cada tipo los dice modulosDelNicho (utils/modulos.js).
// Los formularios no saben dónde están: siempre llaman a useDestinoDelPlan().

/** @typedef {import('~/stores/planes.js').PlanDeZenda} PlanDeZenda */
/** @typedef {import('~/stores/planes.js').ModuloDeZenda} ModuloDeZenda */

/**
 * @typedef {object} CatalogoDelDestino
 * @property {PlanDeZenda[]} planes Los planes que se pueden asignar (sin los archivados).
 * @property {ModuloDeZenda[]} modulos
 * @property {string} estadoCarga sin_cargar · cargando · listo · error
 * @property {string} errorCarga
 * @property {(opciones?: { forzar?: boolean }) => Promise<void>} cargar
 */

/**
 * @typedef {object} DestinoDelPlan
 * @property {CatalogoDelDestino} catalogo
 * @property {(pago: { plan: string, cicloPago: string, nota?: string }) => Promise<any>} registrarPago
 *   Responde con el negocio (o la ficha, en la consola) ya al día.
 * @property {(cambios: Record<string, unknown>) => Promise<any>} ajustar Corrige la
 *   suscripción o el plan personalizado; responde con el negocio (o la ficha) como quedó.
 * @property {boolean} enLaConsola Para los textos: en la consola se habla del negocio.
 */

/** @type {import('vue').InjectionKey<DestinoDelPlan>} */
const CLAVE_DESTINO = Symbol('destinoDelPlan');

/**
 * El destino de los formularios del plan: el que indicó la ficha de la consola o, si nadie
 * indicó uno, el negocio de la sesión.
 * @returns {DestinoDelPlan}
 */
export function useDestinoDelPlan() {
  return inject(CLAVE_DESTINO, null) ?? destinoDelNegocioActual();
}

/**
 * Indica a los formularios de esta parte de la pantalla a dónde guardar.
 * @param {DestinoDelPlan} destino
 */
export function proveerDestinoDelPlan(destino) {
  provide(CLAVE_DESTINO, destino);
}

/**
 * El destino de la ficha de un negocio en la consola: sus rutas en /plataforma y el catálogo
 * de la consola (solo los planes que se ofrecen para su tipo de negocio).
 * @param {string} tenantId
 * @param {() => string | undefined} tipoDelNegocio El tipo del negocio de la ficha (llega
 *   cuando carga; mientras tanto, se toma restaurante).
 * @returns {DestinoDelPlan}
 */
export function destinoDeLaConsola(tenantId, tipoDelNegocio = () => undefined) {
  const planes = usePlanesConsolaStore();
  const api = useApiConsola();
  const tipo = () => tipoDelNegocio() ?? 'restaurante';
  return {
    // reactive desenvuelve los computed: los formularios leen arreglos y textos, como siempre.
    catalogo: /** @type {CatalogoDelDestino} */ (
      /** @type {unknown} */ (
        reactive({
          planes: computed(() => planesDelNicho(planes.ofrecidos, tipo())),
          modulos: computed(() => planes.modulos),
          estadoCarga: computed(() => planes.estadoCarga),
          errorCarga: computed(() => planes.errorCarga),
          cargar: planes.cargar,
        })
      )
    ),
    registrarPago: (pago) => api.post(`/plataforma/negocios/${tenantId}/pagos`, pago),
    ajustar: (cambios) => api.patch(`/plataforma/negocios/${tenantId}/suscripcion`, cambios),
    enLaConsola: true,
  };
}

/** @returns {DestinoDelPlan} */
function destinoDelNegocioActual() {
  const api = useApi();
  return {
    catalogo: usePlanesStore(),
    registrarPago: (pago) => api.post('/negocios/actual/suscripcion/pagos', pago),
    ajustar: (cambios) => api.patch('/negocios/actual/suscripcion', cambios),
    enLaConsola: false,
  };
}
