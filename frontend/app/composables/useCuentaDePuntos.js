// @ts-check
// Los puntos del cliente elegido en el cobro (GET /puntos/:clienteId): cuántos tiene, lo que
// valen y las reglas del programa. Se cargan solos cada vez que cambia el cliente, y solo si
// `activa` es verdadero (SuperZenda con el módulo de clientes). Los ve también el cajero.

/** @typedef {import('~/utils/puntos.js').ClienteConPuntos} ClienteConPuntos */
/** @typedef {import('~/utils/puntos.js').ReglasDePuntos} ReglasDePuntos */

/**
 * @param {import('vue').Ref<{ id: string } | null>} cliente
 * @param {import('vue').MaybeRefOrGetter<boolean>} [activa]
 */
export function useCuentaDePuntos(cliente, activa = true) {
  const cuenta = ref(/** @type {ClienteConPuntos | null} */ (null));
  const reglas = ref(/** @type {ReglasDePuntos | null} */ (null));
  const cargando = ref(false);
  const error = ref('');

  /** Se pidió la de otro cliente mientras llegaba: la respuesta vieja no se usa. */
  let pedida = '';

  async function cargar() {
    const id = toValue(activa) ? cliente.value?.id : undefined;
    cuenta.value = null;
    error.value = '';
    pedida = id ?? '';
    if (!id) return;
    cargando.value = true;
    try {
      const respuesta = await useApi().get(`/puntos/${id}`);
      if (pedida !== id) return;
      cuenta.value = respuesta.cliente;
      reglas.value = respuesta.reglas;
    } catch (fallo) {
      if (pedida === id) {
        error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
      }
    } finally {
      if (pedida === id) cargando.value = false;
    }
  }

  watch([() => cliente.value?.id, () => toValue(activa)], cargar, { immediate: true });

  return { cuenta, reglas, cargando, error, recargar: cargar };
}
