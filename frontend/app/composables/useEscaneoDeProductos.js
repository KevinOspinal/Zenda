// @ts-check
// Escanear productos fuera de la caja (registrar una compra, contar el inventario): lo que llega
// del campo de escaneo o de la cámara se busca por código y se agrega a la lista de la pantalla.
// - "12*" antes del código agrega 12; "12*" solo queda esperando el siguiente producto.
// - Una etiqueta de la balanza trae su peso (cantidadEtiqueta).
// - Cada lectura deja un aviso debajo del campo, con su sonido.

/**
 * @typedef {object} OpcionesDelEscaneo
 * @property {(producto: any, cantidad: string | null) => string | null} agregar Agrega el
 *   producto a la lista; devuelve el problema, o null si entró.
 * @property {(producto: any) => string} textoAlAgregar El aviso cuando entra un producto.
 */

/** @param {OpcionesDelEscaneo} opciones */
export function useEscaneoDeProductos({ agregar, textoAlAgregar }) {
  const sonidos = useSonidos();
  const aviso = ref(/** @type {{ tipo: 'exito' | 'error', texto: string } | null} */ (null));
  /** "12*" escrito solo: la cantidad que espera el siguiente producto. */
  const cantidadPendiente = ref(/** @type {string | null} */ (null));

  /**
   * @param {'exito' | 'error'} tipo
   * @param {string} texto
   */
  function avisar(tipo, texto) {
    aviso.value = { tipo, texto };
    if (tipo === 'error') sonidos.error();
    else sonidos.productoAgregado();
  }

  /**
   * Agrega un producto ya encontrado (por código o por nombre), con la cantidad pendiente si
   * había una.
   * @param {any} producto
   * @param {string | null} [cantidad]
   */
  function agregarProducto(producto, cantidad = null) {
    const problema = agregar(producto, cantidad ?? cantidadPendiente.value);
    cantidadPendiente.value = null;
    if (problema) avisar('error', problema);
    else avisar('exito', textoAlAgregar(producto));
  }

  /** @param {string} texto Lo que llegó del campo de escaneo o de la cámara. */
  async function alEscanear(texto) {
    const entrada = leerEntrada(texto);
    if (!entrada) return avisar('error', 'No entendimos esa cantidad.');
    if (!entrada.codigo) {
      cantidadPendiente.value = entrada.cantidad;
      return;
    }
    const cantidad = entrada.cantidad ?? cantidadPendiente.value;
    cantidadPendiente.value = null;
    try {
      const producto = await useApi().get(
        `/productos/codigo/${encodeURIComponent(entrada.codigo)}`,
      );
      agregarProducto(producto, cantidad ?? producto.cantidadEtiqueta ?? null);
    } catch (fallo) {
      const noExiste = fallo instanceof ErrorApi && fallo.codigo === 'PRODUCTO_NO_ENCONTRADO';
      avisar(
        'error',
        noExiste
          ? `Ningún producto tiene el código ${entrada.codigo}. Créalo en Productos.`
          : fallo instanceof ErrorApi
            ? fallo.message
            : MENSAJE_ERROR_GENERICO,
      );
    }
  }

  function limpiar() {
    aviso.value = null;
    cantidadPendiente.value = null;
  }

  return { aviso, cantidadPendiente, alEscanear, agregarProducto, avisar, limpiar };
}
