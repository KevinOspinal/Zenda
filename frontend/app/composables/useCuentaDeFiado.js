// @ts-check
// La cuenta de fiado del cliente elegido (GET /fiado/:clienteId): su cupo, lo que debe y lo que
// le queda. Se carga sola cada vez que cambia el cliente, y solo si `activa` es verdadero (en el
// cobro, cuando se está fiando). La pueden ver todos los de la caja, también el cajero.

/** @typedef {import('~/utils/fiado.js').CuentaDeFiado} CuentaDeFiado */

/**
 * @param {import('vue').Ref<{ id: string } | null>} cliente
 * @param {import('vue').MaybeRefOrGetter<boolean>} [activa]
 */
export function useCuentaDeFiado(cliente, activa = true) {
  const cuenta = ref(/** @type {CuentaDeFiado | null} */ (null));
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
      const { cliente: datos } = await useApi().get(`/fiado/${id}`);
      if (pedida === id) cuenta.value = datos;
    } catch (fallo) {
      if (pedida === id) {
        error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
      }
    } finally {
      if (pedida === id) cargando.value = false;
    }
  }

  watch([() => cliente.value?.id, () => toValue(activa)], cargar, { immediate: true });

  return { cuenta, cargando, error, recargar: cargar };
}
