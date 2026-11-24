// @ts-check
// Ondas que salen del punto donde se toca una tarjeta: la respuesta al toque se ve justo bajo
// el dedo, antes de que la pantalla cambie. Cada toque agrega una onda en esa posición y se
// quita sola al terminar. Con "reducir movimiento" no se agregan: el toque ya se nota porque
// la tarjeta se hunde.

/** Cuánto dura cada onda (igual que su animación); después se quita. */
const DURACION_ONDA_MS = 550;

/**
 * @typedef {{ id: number, x: number, y: number, tamano: number }} OndaDeToque Posición del
 *   toque dentro de la tarjeta y el diámetro con que la onda alcanza a cubrirla toda.
 */

export function useOndasDeToque() {
  const ondas = ref(/** @type {OndaDeToque[]} */ ([]));
  const movimiento = usePreferredReducedMotion();
  let siguienteId = 0;

  /**
   * Agrega una onda donde se tocó (pointerdown sobre la tarjeta).
   * @param {PointerEvent} evento
   */
  function alPresionar(evento) {
    if (movimiento.value === 'reduce') return;
    const tarjeta = /** @type {HTMLElement} */ (evento.currentTarget);
    const caja = tarjeta.getBoundingClientRect();
    const x = evento.clientX - caja.left;
    const y = evento.clientY - caja.top;
    // Hasta la esquina más lejana del toque: así cubre la tarjeta desde cualquier punto.
    const tamano = 2 * Math.hypot(Math.max(x, caja.width - x), Math.max(y, caja.height - y));
    const id = siguienteId++;
    ondas.value.push({ id, x, y, tamano });
    setTimeout(() => {
      ondas.value = ondas.value.filter((onda) => onda.id !== id);
    }, DURACION_ONDA_MS);
  }

  return { ondas, alPresionar };
}
