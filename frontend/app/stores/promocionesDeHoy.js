// @ts-check
// Las promociones de hoy para el menú de un restaurante (GET /promociones/hoy): cada plato
// muestra las que rigen ahora ("2x1 hasta 7:00 p. m."). Solo son para verlas: el descuento de
// cada pedido lo calcula el backend.
// - Se traen solo con el módulo de promociones (plan Pro).
// - Se guardan unos minutos: si la gerencia crea o pausa una, el menú se pone al día solo al
//   volver a abrirlo pasado ese tiempo.
// - Si no se pueden traer (por ejemplo, sin señal), el menú sigue igual, sin etiquetas.

/** Cuánto sirve la lista antes de volver a pedirla. */
const VIGENCIA_MS = 3 * 60 * 1000;

export const usePromocionesDeHoyStore = defineStore('promocionesDeHoy', () => {
  const sesion = useSesionStore();
  const lista = ref(/** @type {import('~/utils/promociones.js').PromocionDeHoy[]} */ ([]));
  /** De qué negocio es la lista y cuándo se trajo (otra sesión la vuelve a pedir). */
  let traidaPara = '';
  let traidaEn = 0;
  /** La petición en camino y de qué negocio es. */
  /** @type {{ negocioId: string, promesa: Promise<void> } | null} */
  let enCamino = null;

  /** Las trae si hace falta: con el módulo, si no se han traído o si ya pasó su vigencia. */
  function cargar() {
    if (!sesion.esRestaurante || !sesion.tiene('promociones')) {
      lista.value = [];
      return Promise.resolve();
    }
    const negocioId = sesion.negocio?.id ?? '';
    if (traidaPara === negocioId && Date.now() - traidaEn < VIGENCIA_MS) return Promise.resolve();
    if (enCamino?.negocioId === negocioId) return enCamino.promesa;

    const promesa = useApi()
      .get('/promociones/hoy')
      .then((promociones) => {
        // Si mientras tanto cambió la sesión, esta lista ya no sirve.
        if ((sesion.negocio?.id ?? '') !== negocioId) return;
        lista.value = Array.isArray(promociones) ? promociones : [];
        traidaPara = negocioId;
        traidaEn = Date.now();
      })
      // Sin las promociones, el menú funciona igual: solo no muestra las etiquetas.
      .catch(() => {})
      .finally(() => {
        if (enCamino?.promesa === promesa) enCamino = null;
      });
    enCamino = { negocioId, promesa };
    return promesa;
  }

  return { lista, cargar };
});
