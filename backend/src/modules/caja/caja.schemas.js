// @ts-check
// Esquemas Zod de la caja (turnos, arqueo, retiros y egresos).
//
// `cajaId`: en un supermercado (SuperZenda) cada equipo de caja dice cuál es la suya. En un
// restaurante no va (tiene una sola caja). Lo revisa el servicio, que sabe el tipo del negocio.
import { z } from 'zod';
import { esquemaId, esquemaMonto, esquemaPin } from '../../lib/esquemas.js';

/**
 * Lo que pasa con el efectivo de un turno sin ser una venta:
 * - retiro: se saca efectivo del cajón para guardarlo (por seguridad).
 * - egreso: se paga algo con el efectivo del cajón; lleva el motivo.
 * - apertura_cajon: se abre el cajón sin vender (no mueve dinero).
 */
export const TIPOS_MOVIMIENTO_CAJA = /** @type {const} */ (['retiro', 'egreso', 'apertura_cajon']);

/** GET /caja/estado y GET /caja/actual: la caja de este equipo (solo en un supermercado). */
export const esquemaCajaElegida = z.object({
  cajaId: esquemaId.optional(),
});

/** POST /caja/abrir: efectivo con el que se abre la caja (la base para dar cambio). */
export const esquemaAbrirCaja = z.object({
  montoInicial: esquemaMonto,
  cajaId: esquemaId.optional(),
});

/** POST /caja/cerrar: efectivo que el cajero cuenta físicamente al cerrar (arqueo). */
export const esquemaCerrarCaja = z.object({
  montoContado: esquemaMonto,
  cajaId: esquemaId.optional(),
});

/**
 * POST /caja/movimientos: un retiro, un egreso o abrir el cajón.
 * - Supermercado: llega la caja. Si quien está en la caja puede autorizar (supervisor,
 *   administrador o dueño), lo autoriza él mismo. Si es un cajero, llegan también quien
 *   autoriza (`supervisorId`) y su PIN.
 * - Restaurante: sin caja ni PIN; lo registra quien está en la caja.
 */
export const esquemaMovimientoCaja = z
  .object({
    cajaId: esquemaId.optional(),
    tipo: z.enum(TIPOS_MOVIMIENTO_CAJA, 'el tipo debe ser retiro, egreso o apertura_cajon'),
    monto: esquemaMonto.optional(),
    motivo: z.string().trim().max(200, 'máximo 200 caracteres').optional(),
    supervisorId: esquemaId.optional(),
    pin: esquemaPin.optional(),
  })
  .superRefine((datos, contexto) => {
    // 1. Los retiros y egresos llevan cuánto; abrir el cajón no mueve dinero.
    const conMonto = datos.tipo !== 'apertura_cajon';
    if (conMonto && (datos.monto === undefined || Number(datos.monto) <= 0)) {
      contexto.addIssue({ code: 'custom', path: ['monto'], message: 'debe ser mayor que 0' });
    }
    if (!conMonto && datos.monto !== undefined) {
      contexto.addIssue({
        code: 'custom',
        path: ['monto'],
        message: 'abrir el cajón no lleva monto',
      });
    }
    // 2. Un egreso dice en qué se gastó.
    if (datos.tipo === 'egreso' && !datos.motivo) {
      contexto.addIssue({
        code: 'custom',
        path: ['motivo'],
        message: 'escriba en qué se gastó',
      });
    }
    // 3. Quien autoriza y su PIN van juntos.
    if ((datos.supervisorId === undefined) !== (datos.pin === undefined)) {
      contexto.addIssue({
        code: 'custom',
        path: ['pin'],
        message: 'quien autoriza y su PIN van juntos',
      });
    }
  });
