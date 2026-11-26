// @ts-check
// Últimos recibos de venta del negocio, para reimprimirlos desde la caja y, en un supermercado,
// anular una venta cobrada o devolver productos de ella. Solo los emiten los negocios que no
// facturan electrónicamente.
//
// - La lista viene de GET /recibos: un resumen de cada recibo, del más reciente al más antiguo.
// - Para reimprimir se trae el pedido completo con GET /pedidos/:id, que trae el recibo con los
//   datos del negocio con que se emitió: la copia sale igual al original.

export const useRecibosStore = defineStore('recibos', () => {
  /** Recibos de la última consulta. */
  const lista = ref(/** @type {any[]} */ ([]));
  /** sin_cargar · cargando · listo · error */
  const estadoCarga = ref('sin_cargar');
  /** Número buscado en la última consulta; null si se trajeron los últimos. */
  const numeroBuscado = ref(/** @type {number | null} */ (null));

  /**
   * Trae los últimos recibos o, con un número, ese recibo.
   * @param {number | null} [numero]
   */
  async function cargar(numero = null) {
    estadoCarga.value = 'cargando';
    numeroBuscado.value = numero;
    try {
      const recibos = await useApi().get('/recibos', numero ? { numero } : undefined);
      // Si mientras tanto se buscó otro número, esta respuesta ya no sirve.
      if (numeroBuscado.value !== numero) return;
      lista.value = recibos;
      estadoCarga.value = 'listo';
    } catch {
      if (numeroBuscado.value === numero) estadoCarga.value = 'error';
    }
  }

  /**
   * Pedido completo de un recibo, listo para imprimir.
   * @param {string} pedidoId
   */
  function traerPedido(pedidoId) {
    return useApi().get(`/pedidos/${pedidoId}`);
  }

  /**
   * Anula la venta de un recibo (POST /pedidos/:id/anular). Si la anula un cajero, van quién
   * autoriza y su PIN. El servidor devuelve el inventario y deja todo en la auditoría; aquí solo
   * se marca la venta como anulada en la lista, sin volver a consultarla.
   * @param {string} pedidoId
   * @param {string} motivo
   * @param {{ supervisorId: string, pin: string }} [credenciales]
   */
  async function anular(pedidoId, motivo, credenciales) {
    await useApi().post(`/pedidos/${pedidoId}/anular`, { motivo, ...credenciales });
    for (const recibo of lista.value) {
      if (recibo.pedidoId === pedidoId) recibo.pedido.estado = 'anulado';
    }
  }

  /**
   * Lo que se puede devolver de una venta (GET /devoluciones/venta/:pedidoId): cada producto con
   * lo que se vendió y lo ya devuelto, y si no se puede, por qué.
   * @param {string} pedidoId
   */
  function paraDevolver(pedidoId) {
    return useApi().get(`/devoluciones/venta/${pedidoId}`);
  }

  /**
   * Registra una devolución en la caja de este equipo (POST /devoluciones). El efectivo sale de
   * su turno: se pone al día el resumen. En la lista, la venta queda con su devolución (ya no
   * se anula).
   * @param {{ pedidoId: string, claveIdempotencia: string, motivo: string, esCambio: boolean,
   *   items: { itemId: string, cantidad: string, danado: boolean }[], supervisorId?: string,
   *   pin?: string }} datos
   * @returns {Promise<{ devolucion: any, repetida: boolean }>}
   */
  async function devolver(datos) {
    const caja = useCajaStore();
    const respuesta = await useApi().post('/devoluciones', caja.conLaCaja(datos));
    for (const recibo of lista.value) {
      if (recibo.pedidoId !== datos.pedidoId) continue;
      const devoluciones = recibo.pedido.devoluciones ?? [];
      if (!respuesta.repetida) devoluciones.push({ valor: respuesta.devolucion.valor });
      recibo.pedido.devoluciones = devoluciones;
    }
    caja.cargarTurno();
    return respuesta;
  }

  return { lista, estadoCarga, numeroBuscado, cargar, traerPedido, anular, paraDevolver, devolver };
});
