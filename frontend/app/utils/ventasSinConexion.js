// @ts-check
// Cuentas de las ventas hechas sin internet (fase S7), sin Vue ni el API:
// - El cambio que se le dio al cliente (con internet lo calcula el API).
// - Si un precio cambió antes de enviarla: los pagos ajustados al total de hoy. Lo que cambia
//   va al pago en efectivo (o al primero), y la diferencia con lo que de verdad entró a la caja
//   se ve en el arqueo.
// - El comprobante de una venta guardada: el recibo todavía no tiene número (lo pone el API al
//   recibirla), así que sale como provisional, con un código de la venta.
// Se prueban en tests/unit/ventasSinConexion.test.js.
import { aDecimal, montoComoTexto, sumar } from './dinero.js';

/**
 * @typedef {{ metodo: string, monto: string, recibido?: string, referencia?: string }} PagoDeVenta
 */

/**
 * El cambio de una venta: lo recibido en efectivo menos lo que se cobró.
 * @param {PagoDeVenta[]} pagos
 */
export function cambioDeLosPagos(pagos) {
  return sumar(
    pagos
      .filter((pago) => pago.recibido)
      .map((pago) => aDecimal(pago.recibido ?? '0').minus(pago.monto)),
  ).toFixed(2);
}

/**
 * Los pagos de una venta guardada ajustados a su total de hoy. Null si no se puede (el pago
 * quedaría en cero o negativo).
 * @param {PagoDeVenta[]} pagos
 * @param {import('./dinero.js').ValorDinero} totalNuevo
 * @returns {PagoDeVenta[] | null}
 */
export function pagosConElTotalNuevo(pagos, totalNuevo) {
  const diferencia = aDecimal(totalNuevo).minus(sumar(pagos.map((pago) => pago.monto)));
  if (diferencia.isZero()) return pagos;
  const indice = Math.max(
    pagos.findIndex((pago) => pago.metodo === 'efectivo'),
    0,
  );
  const ajustado = /** @type {PagoDeVenta} */ (pagos[indice]);
  const monto = aDecimal(ajustado.monto).plus(diferencia);
  if (monto.lessThanOrEqualTo(0)) return null;
  // Lo recibido ya no alcanza si el total subió: se quita (el cambio ya se dio).
  const { recibido, ...resto } = ajustado;
  const conRecibido = recibido && aDecimal(recibido).greaterThanOrEqualTo(monto);
  return pagos.map((pago, posicion) =>
    posicion === indice
      ? { ...resto, monto: montoComoTexto(monto), ...(conRecibido ? { recibido } : {}) }
      : pago,
  );
}

/**
 * Los datos del negocio que van arriba del recibo (los mismos que guarda el API en cada
 * recibo), sacados de GET /negocios/actual.
 * @param {Record<string, any>} negocio
 */
export function encabezadoDelRecibo(negocio) {
  const { nombre, nit, ciudad = null, direccion = null, telefono = null } = negocio;
  return { nombre, nit, ciudad, direccion, telefono, pieRecibo: negocio.pieRecibo ?? null };
}

/**
 * El código corto de una venta guardada, para reconocerla en el comprobante: las 8 primeras
 * letras de su uuid ("3F9A-C21B").
 * @param {string} uuidOffline
 */
export function codigoDeLaVenta(uuidOffline) {
  const letras = uuidOffline.replaceAll('-', '').slice(0, 8).toUpperCase();
  return `${letras.slice(0, 4)}-${letras.slice(4)}`;
}

/**
 * Una venta guardada en el equipo con la forma de un pedido del API, para imprimirla con el
 * mismo recibo (ReciboDeVenta). El recibo va marcado como provisional y sin número.
 * @param {import('../offline/ventas.js').VentaSinEnviar} venta
 * @param {{ encabezado: ReturnType<typeof encabezadoDelRecibo>, atendio: string | null }} datos
 */
export function pedidoDeLaVentaGuardada(venta, { encabezado, atendio }) {
  return {
    id: venta.uuidOffline,
    tipo: 'mostrador',
    estado: 'pagado',
    total: venta.total,
    propina: '0',
    mesero: atendio ? { nombre: atendio } : null,
    items: venta.lineas.map((linea) => ({
      id: linea.id,
      cantidad: linea.cantidad,
      producto: { nombre: linea.nombre },
      precioUnitario: linea.precio,
      descuento: venta.descuentos?.[linea.id]?.descuento ?? '0',
      promocion: venta.descuentos?.[linea.id]
        ? { nombre: venta.descuentos[linea.id]?.promocion }
        : null,
    })),
    pagos: venta.cuerpo.pagos.map((/** @type {PagoDeVenta} */ pago, indice) => ({
      id: String(indice),
      ...pago,
    })),
    recibo: {
      numero: null,
      provisional: true,
      codigo: codigoDeLaVenta(venta.uuidOffline),
      emitidoEn: venta.cuerpo.vendidaEn,
      encabezado,
    },
  };
}
