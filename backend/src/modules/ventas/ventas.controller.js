// @ts-check
// Controlador de la venta rápida de SuperZenda: recibe la venta ya validada, la registra y avisa
// en tiempo real a las demás pantallas del negocio.
import { obtenerSesion } from '../../middlewares/auth.js';
import * as eventos from '../pedidos/pedidos.eventos.js';
import { venderEnUnPaso } from '../pedidos/pedidos.service.js';

/**
 * POST /ventas → 201 con la venta cobrada (200 si ya había llegado).
 * @type {import('express').RequestHandler}
 */
export async function vender(_req, res) {
  const resultado = await venderEnUnPaso(obtenerSesion(res), res.locals.entrada.body);
  // Un reenvío de una venta que ya estaba no genera un aviso nuevo.
  if (!resultado.repetida) {
    eventos.avisarPedidoPagado(
      /** @type {import('../pedidos/pedidos.eventos.js').PedidoCompleto} */ (resultado.pedido),
    );
  }
  res.status(resultado.repetida ? 200 : 201).json(resultado);
}
