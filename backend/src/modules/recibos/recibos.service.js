// @ts-check
// Consulta de los recibos de venta, para reimprimirlos desde la caja. Se emiten al cobrar
// (ver pedidos/recibos.js); para reimprimir uno se trae su pedido completo con GET /pedidos/:id.
import { conNegocio } from '../../lib/negocio.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */

/** Cuántos recibos muestra la caja: los del día o poco más. Los viejos se buscan por número. */
const ULTIMOS = 20;

/**
 * Lista los últimos recibos del negocio, del más reciente al más antiguo, con un resumen de
 * su pedido para reconocerlo en la caja y saber si se puede anular. Con `numero`, trae solo ese
 * recibo.
 * @param {DatosSesion} sesion
 * @param {{ numero?: number }} filtros
 */
export function listarRecibos(sesion, { numero }) {
  return conNegocio(sesion.tenantId, (tx) =>
    tx.reciboVenta.findMany({
      where: numero === undefined ? {} : { numero },
      orderBy: { numero: 'desc' },
      take: ULTIMOS,
      select: {
        id: true,
        pedidoId: true,
        numero: true,
        emitidoEn: true,
        pedido: {
          select: {
            tipo: true,
            numero: true,
            nombreCliente: true,
            total: true,
            // Para saber en la caja si la venta ya se anuló o si todavía se puede anular (solo
            // mientras su turno siga abierto).
            estado: true,
            turno: { select: { cerradoEn: true } },
            // SuperZenda: lo que ya se devolvió de la venta (una venta con devoluciones ya no se
            // anula).
            devoluciones: { select: { valor: true } },
            mesa: { select: { nombre: true } },
            pagos: { select: { metodo: true } },
          },
        },
      },
    }),
  );
}
