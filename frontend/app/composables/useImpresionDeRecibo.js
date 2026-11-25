// @ts-check
// Imprimir el recibo de venta de un pedido (ver useImpresion).
//
// El original se imprime al cobrar. Cualquier impresión posterior sale marcada como COPIA, para
// que nadie la presente como otra venta.
//
// El recibo lleva cómo pagar por Bre-B (el QR del negocio y su llave): antes de imprimir se
// piden de nuevo los datos del negocio, para que una llave recién cambiada salga bien. Si no se
// pueden traer, se usan los que ya se tenían, o el recibo sale sin ese bloque: el recibo no se
// queda sin imprimir por eso.

export function useImpresionDeRecibo() {
  const { documento, imprimir: imprimirDocumento } = useImpresion();
  const negocioStore = useNegocioStore();

  /** Pedido (con su recibo) que se imprime; null si lo que se imprime no es un recibo. */
  const pedido = computed(() =>
    documento.value?.tipo === 'recibo' ? documento.value.pedido : null,
  );
  /** Si lo que se imprime es una copia (una reimpresión). */
  const copia = computed(() => documento.value?.tipo === 'recibo' && documento.value.copia);
  /** Se están trayendo los datos del negocio (para el estado de carga del botón). */
  const preparando = ref(false);

  /** Los datos del negocio al día, los que ya se tenían o null. Nunca falla. */
  async function datosDelNegocio() {
    try {
      return await negocioStore.cargar({ forzar: true });
    } catch {
      return negocioStore.datos;
    }
  }

  /**
   * @param {any} pedidoConRecibo Pedido completo con su `recibo` (forma del API).
   * @param {{ copia?: boolean, negocio?: any }} [opciones] `copia: true` en las reimpresiones.
   *   `negocio`: los datos del negocio ya traídos; así no se piden (sin internet, por ejemplo).
   */
  async function imprimir(pedidoConRecibo, opciones = {}) {
    preparando.value = true;
    try {
      const negocio = opciones.negocio === undefined ? await datosDelNegocio() : opciones.negocio;
      await imprimirDocumento({
        tipo: 'recibo',
        pedido: pedidoConRecibo,
        copia: opciones.copia ?? false,
        negocio,
      });
    } finally {
      preparando.value = false;
    }
  }

  return { pedido, copia, preparando, imprimir };
}
