// @ts-check
// Lo que hace el administrador de Zenda con la suscripción de un negocio: registrar un pago
// (corre el vencimiento 1 mes o 1 año) y corregir la suscripción o armar su plan personalizado
// (plan, prueba, ciclo, fecha, suspensión, módulos, límites de usuarios y de cajas y precio). Todo queda en
// la auditoría del negocio. Las reglas de fechas están en suscripcion.js y las de los ajustes
// en planDelNegocio.js.
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { AppError } from '../../lib/errors.js';
import { fechaParaLaBase, textoDeFecha } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';
import { DATOS_NEGOCIO, presentarNegocio } from './negocios.service.js';
import {
  errorCajasSoloEnSupermercados,
  exigirModulosDelNicho,
  exigirPlanDelNicho,
} from './nichoDelNegocio.js';
import { CAMPOS_PLAN, ajustesQueQuedan } from './planDelNegocio.js';
import { CAMPOS_SUSCRIPCION, vencimientoDespuesDelPago } from './suscripcion.js';

/**
 * Quién lo hace y en qué negocio: el administrador de Zenda del negocio (su sesión) o una cuenta
 * de Zenda desde la consola.
 * @typedef {import('../../lib/auditoria.js').AutorDeAuditoria} AutorDeAuditoria
 */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('./suscripcion.js').CicloPago} CicloPago */
/** @typedef {import('./suscripcion.js').DatosSuscripcion} DatosSuscripcion */
/** @typedef {import('./planDelNegocio.js').PlanDelCatalogo} PlanDelCatalogo */
/** @typedef {import('./planDelNegocio.js').CambiosDeAjustes} CambiosDeAjustes */

/**
 * La suscripción guardada, en texto, para la auditoría.
 * @param {Omit<DatosSuscripcion, 'planDeZenda'>} datos
 */
function paraLaAuditoria(datos) {
  return {
    plan: datos.plan,
    cicloPago: datos.cicloPago,
    venceEl: textoDeFecha(datos.venceEl),
    suspendida: datos.suspendida,
    modulosAgregados: datos.modulosAgregados,
    modulosQuitados: datos.modulosQuitados,
    maxUsuarios: datos.maxUsuarios,
    maxCajas: datos.maxCajas,
    precioAcordado: datos.precioAcordado === null ? null : datos.precioAcordado.toFixed(2),
  };
}

/**
 * El plan con el que queda el negocio. Si es el mismo que tiene, sirve aunque esté archivado
 * (lo conserva); uno nuevo tiene que existir, no estar archivado y ser del tipo del negocio.
 * @param {TransaccionPrisma} tx
 * @param {DatosSuscripcion & { tipoNegocio: import('../../config/nichos.js').TipoNegocio }} anterior
 * @param {string} clave
 * @returns {Promise<PlanDelCatalogo>}
 * @throws {AppError} 422 si el plan no existe, está archivado o es de otro tipo de negocio.
 */
async function planConElQueQueda(tx, anterior, clave) {
  if (clave === anterior.plan) return anterior.planDeZenda;
  const plan = await tx.plan.findUnique({
    where: { clave },
    select: { ...CAMPOS_PLAN, archivado: true },
  });
  if (!plan || plan.archivado) {
    throw new AppError(422, 'PLAN_NO_EXISTE', 'Ese plan no existe o ya no se ofrece');
  }
  exigirPlanDelNicho(plan, anterior.tipoNegocio);
  return plan;
}

/**
 * Guarda la suscripción nueva, la deja en la auditoría con la anterior y entrega el negocio.
 * @param {TransaccionPrisma} tx
 * @param {AutorDeAuditoria} sesion
 * @param {object} cambio
 * @param {DatosSuscripcion} cambio.anterior
 * @param {import('@prisma/client').Prisma.TenantUncheckedUpdateInput} cambio.datos
 * @param {string} cambio.accion
 * @param {string} [cambio.nota]
 */
async function guardarSuscripcion(tx, sesion, { anterior, datos, accion, nota }) {
  const negocio = await tx.tenant.update({
    where: { id: sesion.tenantId },
    data: datos,
    select: DATOS_NEGOCIO,
  });
  await registrarAuditoria(tx, sesion, {
    accion,
    entidad: 'tenants',
    entidadId: sesion.tenantId,
    detalle: {
      anterior: paraLaAuditoria(anterior),
      nuevo: paraLaAuditoria(negocio),
      ...(nota ? { nota } : {}),
    },
  });
  return presentarNegocio(negocio);
}

/**
 * Registra que el negocio pagó un plan: el vencimiento se corre 1 mes o 1 año (ver
 * vencimientoDespuesDelPago), sale de la prueba y, si Zenda lo había suspendido a mano, se
 * reactiva. Si cambia de plan o de ciclo, los ajustes se acomodan (ver ajustesQueQuedan).
 * @param {AutorDeAuditoria} sesion
 * @param {{ plan: string, cicloPago: CicloPago, nota?: string }} pago
 * @throws {AppError} 422 si el plan no existe, está archivado o es de otro tipo de negocio.
 */
export function registrarPagoSuscripcion(sesion, { plan, cicloPago, nota }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Leer la suscripción como está y el plan pagado.
    const anterior = await tx.tenant.findUniqueOrThrow({
      where: { id: sesion.tenantId },
      select: CAMPOS_SUSCRIPCION,
    });
    const planPagado = await planConElQueQueda(tx, anterior, plan);

    // 2. Calcular hasta cuándo queda pagado y con qué ajustes.
    const venceEl = vencimientoDespuesDelPago(anterior, cicloPago);
    const ajustes = ajustesQueQuedan({
      anteriores: anterior,
      plan: planPagado,
      cambiaDePlan: plan !== anterior.plan,
      cambiaDeCiclo: cicloPago !== anterior.cicloPago,
    });

    // 3. Guardar y dejarlo en la auditoría, con lo que había antes.
    return guardarSuscripcion(tx, sesion, {
      anterior,
      datos: { plan, cicloPago, venceEl: fechaParaLaBase(venceEl), suspendida: false, ...ajustes },
      accion: ACCIONES.REGISTRAR_PAGO_SUSCRIPCION,
      nota,
    });
  });
}

/**
 * Corrige la suscripción y arma el plan personalizado del negocio.
 * - Plan: cambiarlo no cambia la prueba (un negocio en prueba pasa a probar otro plan).
 * - Prueba: `enPrueba: true` la vuelve a la prueba (borra el ciclo); dar un ciclo la saca. Un
 *   negocio fuera de la prueba necesita su ciclo.
 * - Fecha y suspensión a mano.
 * - Módulos, límites de usuarios y de cajas y precio acordado (ver ajustesQueQuedan).
 * @param {AutorDeAuditoria} sesion
 * @param {{ plan?: string, enPrueba?: boolean, cicloPago?: CicloPago, venceEl?: string,
 *   suspendida?: boolean } & CambiosDeAjustes} datos
 * @throws {AppError} 422 si el plan no existe o es de otro tipo de negocio, si un módulo es de
 *   otro tipo de negocio, si se le pone límite de cajas a un restaurante o si queda fuera de la
 *   prueba sin ciclo de pago.
 */
export function ajustarSuscripcion(sesion, datos) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Leer la suscripción como está y el plan con el que queda.
    const anterior = await tx.tenant.findUniqueOrThrow({
      where: { id: sesion.tenantId },
      select: CAMPOS_SUSCRIPCION,
    });
    const clavePlan = datos.plan ?? anterior.plan;
    const plan = await planConElQueQueda(tx, anterior, clavePlan);

    // 2. Los módulos que se encienden tienen que ser del tipo del negocio, y solo un
    //    supermercado tiene límite de cajas.
    if (datos.modulos) exigirModulosDelNicho(datos.modulos, anterior.tipoNegocio);
    if (typeof datos.maxCajas === 'number' && anterior.tipoNegocio !== 'supermercado') {
      throw errorCajasSoloEnSupermercados();
    }

    // 3. La prueba no tiene ciclo; fuera de ella, el negocio necesita uno.
    const cicloPago = datos.enPrueba ? null : (datos.cicloPago ?? anterior.cicloPago);
    if (datos.enPrueba === false && !cicloPago) {
      throw new AppError(422, 'FALTA_CICLO_DE_PAGO', 'Indique si el plan se paga mensual o anual');
    }

    // 4. Los ajustes con los que queda.
    const ajustes = ajustesQueQuedan({
      anteriores: anterior,
      plan,
      cambiaDePlan: clavePlan !== anterior.plan,
      cambiaDeCiclo: cicloPago !== anterior.cicloPago,
      cambios: {
        modulos: datos.modulos,
        maxUsuarios: datos.maxUsuarios,
        maxCajas: datos.maxCajas,
        precioAcordado: datos.precioAcordado,
      },
    });

    // 5. Guardar y dejarlo en la auditoría, con lo que había antes.
    return guardarSuscripcion(tx, sesion, {
      anterior,
      datos: {
        plan: clavePlan,
        cicloPago,
        venceEl: datos.venceEl ? fechaParaLaBase(datos.venceEl) : undefined,
        suspendida: datos.suspendida,
        ...ajustes,
      },
      accion: ACCIONES.CAMBIAR_SUSCRIPCION,
    });
  });
}
