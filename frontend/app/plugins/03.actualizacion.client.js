// @ts-check
// Actualización automática de la app: cuando hay una versión nueva, se aplica sola, sin aviso
// ni botón (el negocio nunca decide cuándo actualizar). El service worker la descarga por su
// cuenta (al abrir la app y cada hora) y queda esperando; aquí se aplica, recargando la página,
// solo en un momento seguro:
// - al cambiar de pantalla;
// - cuando la app queda en segundo plano (otra pestaña, minimizada);
// - después de 5 minutos sin que nadie la toque.
// Nunca con una ventana abierta (un cobro, una confirmación), con algo escrito en un campo, con
// una venta en curso en la caja rápida ni mientras se envían las ventas guardadas sin internet.

/** Minutos sin tocar la app para tomarla como libre. */
const MINUTOS_SIN_USO = 5;

export default defineNuxtPlugin((nuxtApp) => {
  const router = useRouter();
  const { idle } = useIdle(MINUTOS_SIN_USO * 60 * 1000);

  // El plugin de la PWA se instala después de este: se espera a que la app esté montada.
  nuxtApp.hook('app:mounted', () => {
    const pwa = nuxtApp.$pwa;
    // Sin service worker (en desarrollo y en las pruebas) no hay nada que actualizar.
    if (!pwa) return;

    /** @param {{ revisarCampos: boolean }} opciones */
    function actualizarSiEsSeguro({ revisarCampos }) {
      if (!pwa.needRefresh || hayAlgoEnCurso({ revisarCampos })) return;
      pwa.updateServiceWorker();
    }

    // Al cambiar de pantalla, lo escrito en la anterior ya se dejó: no se revisan los campos
    // (además, la pantalla nueva todavía no está dibujada).
    router.afterEach((destino, origen) => {
      if (destino.path !== origen.path) actualizarSiEsSeguro({ revisarCampos: false });
    });
    useEventListener(document, 'visibilitychange', () => {
      if (document.visibilityState === 'hidden') actualizarSiEsSeguro({ revisarCampos: true });
    });
    watch(idle, (sinUso) => {
      if (sinUso) actualizarSiEsSeguro({ revisarCampos: true });
    });
  });
});

/**
 * Si recargar ahora le haría perder algo a quien usa la app.
 * @param {{ revisarCampos: boolean }} opciones
 */
function hayAlgoEnCurso({ revisarCampos }) {
  // 1. Una ventana abierta: un cobro, un formulario en un modal, una confirmación.
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return true;

  // 2. Una venta en la caja rápida o ventas guardadas enviándose.
  if (!useVentaRapidaStore().vacia || useCajaSinConexionStore().enviando) return true;

  // 3. Algo escrito en un campo de la pantalla.
  if (!revisarCampos) return false;
  const campos = document.querySelectorAll('input, textarea');
  return [...campos].some(
    (campo) =>
      (campo instanceof HTMLTextAreaElement ||
        (campo instanceof HTMLInputElement &&
          !['hidden', 'checkbox', 'radio', 'button', 'submit'].includes(campo.type))) &&
      campo.value.trim() !== '',
  );
}
