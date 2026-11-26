// @ts-check
// El saldo a favor de un cambio (SuperZenda): el cliente devolvió productos y se lleva otros.
// Lo devuelto queda como saldo en la caja rápida de este equipo; al cobrar la venta nueva se
// usa como parte del pago (ver CobroRapido) y solo se cobra o se devuelve la diferencia.
//
// Se guarda en el equipo, como la venta en curso: si se recarga la página, no se pierde. Es de
// un negocio y de una caja: en otra no sirve. Si el cliente al final no se lleva nada, se le
// entrega en efectivo y se borra (entregarEnEfectivo).
import { aDecimal, sumar } from '~/utils/dinero.js';

/**
 * @typedef {{ tenantId: string | null, cajaId: string | null, numeros: number[], valor: string }} SaldoGuardado
 * `numeros`: las devoluciones que lo dejaron. `valor`: el efectivo que salió del cajón con ellas.
 */

/** @returns {SaldoGuardado} */
const sinSaldo = () => ({ tenantId: null, cajaId: null, numeros: [], valor: '0' });

export const useCambioStore = defineStore('cambio', () => {
  const sesion = useSesionStore();
  const caja = useCajaStore();
  const guardado = useLocalStorage('zenda:saldo-del-cambio', sinSaldo(), { mergeDefaults: true });

  /** El saldo a favor de esta caja, o null si no hay. */
  const saldo = computed(() => {
    const { tenantId, cajaId, numeros, valor } = guardado.value;
    const esDeEstaCaja = tenantId === sesion.negocio?.id && cajaId === caja.cajaId;
    if (!esDeEstaCaja || !aDecimal(valor || 0).greaterThan(0)) return null;
    return { numeros, valor: aDecimal(valor) };
  });

  /**
   * Empieza un cambio con lo que salió del cajón en la devolución. Si ya había un saldo en esta
   * caja (dos devoluciones seguidas), se suman.
   * @param {{ numero: number, efectivo: string }} devolucion La respuesta de POST /devoluciones.
   */
  function empezar(devolucion) {
    const anterior = saldo.value;
    guardado.value = {
      tenantId: sesion.negocio?.id ?? null,
      cajaId: caja.cajaId,
      numeros: [...(anterior?.numeros ?? []), devolucion.numero],
      valor: sumar([anterior?.valor ?? 0, devolucion.efectivo]).toFixed(2),
    };
  }

  /** El saldo ya se usó en la venta nueva (o se entregó en efectivo). */
  function terminar() {
    guardado.value = sinSaldo();
  }

  return { saldo, empezar, terminar, entregarEnEfectivo: terminar };
});
