// @ts-check
// Las dos cuentas de "Dividir la cuenta" mientras se reparten los productos: qué queda en cada
// una y cuánto vale. La usa ModalDividir; aquí no hay nada de pantalla.
//
// Con promociones, cada cuenta las calcula con sus propios platos (un 2x1 vale solo si las dos
// unidades quedan en la misma): el total y el ahorro de cada cuenta se piden al backend como vista
// previa (POST /pedidos/:id/dividir/simular) un momento después del último toque, así varios
// toques seguidos hacen una sola consulta. Mientras llega, o si no llega, cada cuenta muestra la
// suma de sus productos sin promociones (`totalesSinPromociones` lo dice).

/**
 * Un producto en una de las dos cuentas, con las unidades que quedan o que pasan.
 * @typedef {{ item: any, cantidad: number }} LineaDeCuenta
 */

/**
 * @param {object} opciones
 * @param {import('vue').Ref<any>} opciones.pedido El pedido a dividir, con sus ítems.
 * @param {import('vue').Ref<Record<string, number>>} opciones.aMover Unidades de cada ítem que
 *   pasan a la cuenta nueva: { itemId: cantidad }.
 * @param {import('vue').Ref<boolean>} opciones.abierto Si la ventana está abierta.
 */
export function useCuentasDivididas({ pedido, aMover, abierto }) {
  const pedidos = usePedidosStore();

  const items = computed(() => pedido.value?.items ?? []);
  const conPromociones = computed(() => ahorroConPromociones(items.value).greaterThan(0));

  // 1. Las dos cuentas como se verán.
  /** @param {'actual' | 'nueva'} cuenta */
  function lineas(cuenta) {
    return items.value
      .map((/** @type {any} */ item) => {
        const movidas = aMover.value[item.id] ?? 0;
        const cantidad = cuenta === 'nueva' ? movidas : Number(item.cantidad) - movidas;
        return { item, cantidad };
      })
      .filter((linea) => linea.cantidad > 0);
  }
  const actual = computed(() => lineas('actual'));
  const nueva = computed(() => lineas('nueva'));
  /** La cuenta actual debe conservar al menos un producto (regla del backend). */
  const puedeDividir = computed(() => nueva.value.length > 0 && actual.value.length > 0);

  /** Lo que pasa a la cuenta nueva, como lo reciben dividir y su vista previa. */
  const movimientos = computed(() =>
    Object.entries(aMover.value)
      .filter(([, cantidad]) => cantidad > 0)
      .map(([itemId, cantidad]) => ({ itemId, cantidad: String(cantidad) })),
  );

  // 2. La vista previa con promociones. Se guarda con lo que se movió, para no mostrar la de
  //    otra división.
  const vistaPrevia = ref(
    /** @type {{ clave: string, cuentas: { original: any, nuevo: any } } | null} */ (null),
  );
  const fallaLaVistaPrevia = ref(false);
  const claveActual = computed(() => JSON.stringify(movimientos.value));
  watchDebounced(
    claveActual,
    async (clave) => {
      if (!conPromociones.value || !abierto.value || !puedeDividir.value) return;
      try {
        const cuentas = await pedidos.simularDivision(pedido.value.id, movimientos.value);
        if (clave === claveActual.value) vistaPrevia.value = { clave, cuentas };
        fallaLaVistaPrevia.value = false;
      } catch {
        fallaLaVistaPrevia.value = true;
      }
    },
    { debounce: 250 },
  );
  /** La vista previa de lo que se ve ahora (null mientras llega). */
  const cuentasConPromociones = computed(() =>
    vistaPrevia.value?.clave === claveActual.value ? vistaPrevia.value.cuentas : null,
  );
  /** La de una de las dos cuentas. @param {'actual' | 'nueva'} cuenta */
  const simuladaDe = (cuenta) =>
    cuentasConPromociones.value?.[cuenta === 'actual' ? 'original' : 'nuevo'] ?? null;

  /** Los totales todavía van sin promociones (mientras llega la vista previa, o si no llegó). */
  const totalesSinPromociones = computed(
    () => conPromociones.value && nueva.value.length > 0 && !cuentasConPromociones.value,
  );

  // 3. Lo que vale cada cuenta.
  /**
   * El total de una cuenta: sin promociones, la suma de sus productos; con promociones y sin
   * mover nada, el del pedido (ya las trae); si no, el de la vista previa cuando llega.
   * @param {'actual' | 'nueva'} cuenta
   */
  function totalDeLaCuenta(cuenta) {
    const suma = sumar(
      (cuenta === 'actual' ? actual.value : nueva.value).map(({ item, cantidad }) =>
        aDecimal(item.precioUnitario).times(cantidad),
      ),
    );
    if (!conPromociones.value) return suma;
    if (!nueva.value.length) return aDecimal(cuenta === 'actual' ? (pedido.value?.total ?? 0) : 0);
    const simulada = simuladaDe(cuenta);
    return simulada ? aDecimal(simulada.total) : suma;
  }

  /**
   * Lo que se ahorra una cuenta con sus promociones (0 mientras no se sabe).
   * @param {'actual' | 'nueva'} cuenta
   */
  function ahorroDeLaCuenta(cuenta) {
    if (!conPromociones.value) return aDecimal(0);
    if (!nueva.value.length) {
      return cuenta === 'actual' ? ahorroConPromociones(items.value) : aDecimal(0);
    }
    return aDecimal(simuladaDe(cuenta)?.ahorro ?? 0);
  }

  return {
    conPromociones,
    actual,
    nueva,
    puedeDividir,
    movimientos,
    totalDeLaCuenta,
    ahorroDeLaCuenta,
    totalesSinPromociones,
    fallaLaVistaPrevia,
  };
}
