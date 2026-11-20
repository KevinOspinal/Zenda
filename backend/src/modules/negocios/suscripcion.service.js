// @ts-check
// Lo que hace el administrador de Zenda con la suscripción de un negocio: registrar un pago
// (corre el vencimiento 1 mes o 1 año) y corregir el plan, la fecha o la suspensión a mano.
// Todo queda en la auditoría del negocio. Las reglas de fechas están en suscripcion.js.
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { AppError } from '../../lib/errors.js';
import { fechaParaLaBase, textoDeFecha } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';
import { DATOS_NEGOCIO, presentarNegocio } from './negocios.service.js';
import { CAMPOS_SUSCRIPCION, vencimientoDespuesDelPago } from './suscripcion.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('./suscripcion.js').Plan} Plan */
/** @typedef {import('./suscripcion.js').CicloPago} CicloPago */
/** @typedef {import('./suscripcion.js').DatosSuscripcion} DatosSuscripcion */

/**
 * La suscripción guardada, en texto, para la auditoría.
 * @param {DatosSuscripcion} datos
 */
function paraLaAuditoria({ plan, cicloPago, venceEl, suspendida }) {
  return { plan, cicloPago, venceEl: textoDeFecha(venceEl), suspendida };
}

/**
 * Registra que el negocio pagó un plan: el vencimiento se corre 1 mes o 1 año (ver
 * vencimientoDespuesDelPago) y, si Zenda lo había suspendido a mano, se reactiva.
 * @param {DatosSesion} sesion
 * @param {{ plan: Exclude<Plan, 'prueba'>, cicloPago: CicloPago, nota?: string }} pago
 */
export function registrarPagoSuscripcion(sesion, { plan, cicloPago, nota }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Leer la suscripción como está.
    const anterior = await tx.tenant.findUniqueOrThrow({
      where: { id: sesion.tenantId },
      select: CAMPOS_SUSCRIPCION,
    });

    // 2. Calcular hasta cuándo queda pagado y guardar.
    const venceEl = vencimientoDespuesDelPago(anterior, cicloPago);
    const negocio = await tx.tenant.update({
      where: { id: sesion.tenantId },
      data: { plan, cicloPago, venceEl: fechaParaLaBase(venceEl), suspendida: false },
      select: DATOS_NEGOCIO,
    });

    // 3. Dejarlo en la auditoría, con lo que había antes.
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.REGISTRAR_PAGO_SUSCRIPCION,
      entidad: 'tenants',
      entidadId: sesion.tenantId,
      detalle: {
        anterior: paraLaAuditoria(anterior),
        nuevo: paraLaAuditoria(negocio),
        ...(nota ? { nota } : {}),
      },
    });
    return presentarNegocio(negocio);
  });
}

/**
 * Corrige la suscripción: el plan, el ciclo, el último día pagado o la suspensión a mano.
 * La prueba no tiene ciclo de pago; un plan pagado sí.
 * @param {DatosSesion} sesion
 * @param {{ plan?: Plan, cicloPago?: CicloPago, venceEl?: string, suspendida?: boolean }} datos
 * @throws {AppError} 422 si queda un plan pagado sin ciclo de pago.
 */
export function ajustarSuscripcion(sesion, datos) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Leer la suscripción como está.
    const anterior = await tx.tenant.findUniqueOrThrow({
      where: { id: sesion.tenantId },
      select: CAMPOS_SUSCRIPCION,
    });

    // 2. El plan y el ciclo van juntos: en la prueba no hay ciclo.
    const plan = datos.plan ?? anterior.plan;
    const cicloPago = plan === 'prueba' ? null : (datos.cicloPago ?? anterior.cicloPago);
    if (plan !== 'prueba' && !cicloPago) {
      throw new AppError(422, 'FALTA_CICLO_DE_PAGO', 'Indique si el plan se paga mensual o anual');
    }

    // 3. Guardar.
    const negocio = await tx.tenant.update({
      where: { id: sesion.tenantId },
      data: {
        plan,
        cicloPago,
        venceEl: datos.venceEl ? fechaParaLaBase(datos.venceEl) : undefined,
        suspendida: datos.suspendida,
      },
      select: DATOS_NEGOCIO,
    });

    // 4. Dejarlo en la auditoría, con lo que había antes.
    await registrarAuditoria(tx, sesion, {
      accion: ACCIONES.CAMBIAR_SUSCRIPCION,
      entidad: 'tenants',
      entidadId: sesion.tenantId,
      detalle: { anterior: paraLaAuditoria(anterior), nuevo: paraLaAuditoria(negocio) },
    });
    return presentarNegocio(negocio);
  });
}
