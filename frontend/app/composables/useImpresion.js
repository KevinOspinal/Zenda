// @ts-check
// Imprimir un documento sin salir de la pantalla: se dibuja en una zona que solo existe en el
// papel (DocumentoParaImprimir, en app.vue) y se abre el diálogo de impresión del navegador,
// que trae su vista previa: impresora térmica o "Guardar como PDF".
// No se abre en otra pestaña: esa pestaña tendría que renovar la sesión y podría cerrar la de
// la caja.
//
// La hoja sale a la medida del documento, como un tiquete de supermercado: el ancho del rollo
// elegido en este dispositivo (80 o 58 mm) y el largo de lo que se imprime (ver hojaDelRecibo).
// Sin esto, el navegador usaría una hoja carta con el recibo en una esquina.
//
// Hay cinco documentos: el recibo de venta (ver useImpresionDeRecibo), la precuenta (ver
// useImpresionDePrecuenta), el comprobante de un retiro, egreso o apertura del cajón de
// SuperZenda (ver MovimientoDeCaja), el de una devolución (ver DevolverProductos) y las
// etiquetas de góndola (pages/etiquetas.vue). Solo uno se imprime a la vez. Las etiquetas no van en el rollo: salen en hojas carta.

/**
 * @typedef {{ tipo: 'recibo', pedido: any, copia: boolean, negocio: any }
 *   | { tipo: 'precuenta', pedido: any, negocio: any, fecha: string }
 *   | { tipo: 'movimiento', movimiento: import('~/stores/caja.js').MovimientoDeCaja,
 *       caja: string, tipoNegocio: string, negocio: { nombre: string, nit: string } }
 *   | { tipo: 'devolucion', devolucion: any, copia: boolean }
 *   | { tipo: 'etiquetas', etiquetas: import('~/utils/etiquetas.js').DatosDeEtiqueta[],
 *       conCodigo: boolean }} DocumentoParaImprimir
 * `negocio`: los datos del negocio (GET /negocios/actual), para el bloque de Bre-B; en el
 * recibo puede ser null si no se pudieron traer. `fecha` de la precuenta: cuándo se imprimió.
 */

/** Id de la regla con el tamaño de la hoja (una sola, se actualiza en cada impresión). */
const ID_DEL_TAMANO_DE_HOJA = 'zenda-tamano-de-hoja';

export function useImpresion() {
  /** Documento que se está imprimiendo (o el último que se imprimió). */
  const documento = useState(
    'documento-para-imprimir',
    () => /** @type {DocumentoParaImprimir | null} */ (null),
  );
  const preferencias = usePreferenciasStore();

  /** Mide el documento ya dibujado y deja la hoja de su ancho de rollo y de su largo. */
  function ajustarLaHoja() {
    const zona = document.querySelector('.zona-impresion');
    if (!zona) return;
    let regla = document.getElementById(ID_DEL_TAMANO_DE_HOJA);
    if (!regla) {
      regla = document.createElement('style');
      regla.id = ID_DEL_TAMANO_DE_HOJA;
      document.head.append(regla);
    }
    // Las etiquetas van en hojas carta; lo demás, en el rollo a su medida. Sin márgenes: cada
    // hoja de etiquetas ya mide como el papel y trae los suyos (con márgenes, el navegador pone
    // la fecha y la dirección de la página arriba y abajo).
    if (documento.value?.tipo === 'etiquetas') {
      regla.textContent = '@media print { @page { size: letter; margin: 0; } }';
      return;
    }
    const alto = zona.getBoundingClientRect().height;
    regla.textContent = `@media print { ${hojaDelRecibo(preferencias.anchoRecibo, alto)} }`;
  }

  /**
   * Dibuja el documento en la zona de impresión y abre el diálogo de impresión.
   * @param {DocumentoParaImprimir} nuevo
   */
  async function imprimir(nuevo) {
    documento.value = nuevo;
    // Se espera a que el documento esté dibujado para medirlo y abrir el diálogo.
    await nextTick();
    ajustarLaHoja();
    window.print();
  }

  return { documento, imprimir };
}
