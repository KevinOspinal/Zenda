// @ts-check
// La compra que se está registrando (SuperZenda). Queda guardada en el equipo mientras se
// escanea: si se cierra la pantalla o se va la luz a mitad de una factura larga, al volver sigue
// ahí. Es de un negocio: si en el equipo entra otro, empieza vacía.
//
// La clave de idempotencia se crea con el borrador y se repite en cada envío: si la señal se cae
// después de registrar la compra, reenviarla no la duplica.

/**
 * @typedef {object} BorradorDeCompra
 * @property {string} tenantId
 * @property {string} claveIdempotencia
 * @property {string} proveedorId
 * @property {string} numeroFactura
 * @property {'contado' | 'credito'} formaPago
 * @property {string} venceEl AAAA-MM-DD, solo a crédito.
 * @property {string} notas
 * @property {import('~/utils/compras.js').LineaDeCompra[]} lineas
 */

/**
 * @param {string} tenantId
 * @returns {BorradorDeCompra}
 */
function borradorVacio(tenantId) {
  return {
    tenantId,
    claveIdempotencia: generarUuid(),
    proveedorId: '',
    numeroFactura: '',
    formaPago: 'contado',
    venceEl: '',
    notas: '',
    lineas: [],
  };
}

export function useBorradorDeCompra() {
  const sesion = useSesionStore();
  const tenantId = sesion.negocio?.id ?? '';
  const guardado = useLocalStorage('zenda:compra-en-curso', borradorVacio(tenantId), {
    mergeDefaults: true,
  });
  // Un borrador de otro negocio no se muestra.
  if (guardado.value.tenantId !== tenantId) guardado.value = borradorVacio(tenantId);

  const borrador = computed(() => guardado.value);

  /**
   * Agrega un producto (o le suma una unidad si ya estaba). Con `cantidad` ("12*" antes del
   * código, o el peso de una etiqueta de la balanza) se agrega esa cantidad: si el producto ya
   * estaba, se le suma a la que tenía.
   * @param {any} producto
   * @param {string | null} [cantidad]
   * @returns {string | null} El problema, o null si se agregó.
   */
  function agregar(producto, cantidad = null) {
    const anterior = guardado.value.lineas.find((linea) => linea.productoId === producto.id);
    const resultado = agregarALaCompra(guardado.value.lineas, producto);
    if ('error' in resultado) return resultado.error;
    if (!cantidad) {
      guardado.value.lineas = resultado.lineas;
      return null;
    }
    const [primera, ...resto] = resultado.lineas;
    const cantidadFinal =
      anterior && !problemaDeCantidadComprada(anterior)
        ? sumar([normalizarNumero(anterior.cantidad), cantidad]).toString()
        : cantidad;
    guardado.value.lineas = [
      {
        .../** @type {import('~/utils/compras.js').LineaDeCompra} */ (primera),
        cantidad: cantidadFinal,
      },
      ...resto,
    ];
    return null;
  }

  /**
   * Cambia la cantidad o el costo de una línea.
   * @param {string} productoId
   * @param {{ cantidad?: string, costo?: string }} cambios
   */
  function cambiarLinea(productoId, cambios) {
    guardado.value.lineas = guardado.value.lineas.map((linea) =>
      linea.productoId === productoId ? { ...linea, ...cambios } : linea,
    );
  }

  /** @param {string} productoId */
  function quitar(productoId) {
    guardado.value.lineas = guardado.value.lineas.filter(
      (linea) => linea.productoId !== productoId,
    );
  }

  /** Empieza una compra nueva (con otra clave de idempotencia). */
  function vaciar() {
    guardado.value = borradorVacio(tenantId);
  }

  return { borrador, agregar, cambiarLinea, quitar, vaciar };
}
