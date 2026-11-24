// @ts-check
// El conteo de inventario que se está haciendo (SuperZenda). Queda guardado en el equipo
// mientras se cuenta: contar una góndola grande toma rato y, si se cierra la pantalla o se va la
// luz, al volver sigue ahí. Es de un negocio: si en el equipo entra otro, empieza vacío.
//
// No necesita clave de idempotencia: el conteo dice cuánto hay, no cuánto mover. Si se envía dos
// veces, la segunda ya no encuentra diferencias.

/**
 * @typedef {object} ConteoEnCurso
 * @property {string} tenantId
 * @property {string} nota Por ejemplo, "Góndola de aseo".
 * @property {import('~/utils/conteo.js').LineaDeConteo[]} lineas
 */

/**
 * @param {string} tenantId
 * @returns {ConteoEnCurso}
 */
function conteoVacio(tenantId) {
  return { tenantId, nota: '', lineas: [] };
}

export function useConteoEnCurso() {
  const sesion = useSesionStore();
  const tenantId = sesion.negocio?.id ?? '';
  const guardado = useLocalStorage('zenda:conteo-en-curso', conteoVacio(tenantId), {
    mergeDefaults: true,
  });
  // Un conteo de otro negocio no se muestra.
  if (guardado.value.tenantId !== tenantId) guardado.value = conteoVacio(tenantId);

  const conteo = computed(() => guardado.value);

  /**
   * Agrega un producto (o le suma si ya estaba). Ver agregarAlConteo.
   * @param {any} producto
   * @param {string | null} [cantidad]
   * @returns {string | null} El problema, o null si se agregó.
   */
  function agregar(producto, cantidad = null) {
    const resultado = agregarAlConteo(guardado.value.lineas, producto, cantidad);
    if ('error' in resultado) return resultado.error;
    guardado.value.lineas = resultado.lineas;
    return null;
  }

  /**
   * @param {string} productoId
   * @param {string} contado
   */
  function cambiarContado(productoId, contado) {
    guardado.value.lineas = guardado.value.lineas.map((linea) =>
      linea.productoId === productoId ? { ...linea, contado } : linea,
    );
  }

  /** @param {string} productoId */
  function quitar(productoId) {
    guardado.value.lineas = guardado.value.lineas.filter(
      (linea) => linea.productoId !== productoId,
    );
  }

  function vaciar() {
    guardado.value = conteoVacio(tenantId);
  }

  return { conteo, agregar, cambiarContado, quitar, vaciar };
}
