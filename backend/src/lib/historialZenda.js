// @ts-check
// Historial de la consola de Zenda (tabla historial_zenda, solo admite inserciones): qué hizo
// cada cuenta de Zenda. Se registra dentro de la misma transacción que el cambio, como la
// auditoría de los negocios.
//
// Lo que una cuenta de Zenda hace dentro de un negocio (un pago, su plan) queda en la auditoría
// de ese negocio y también aquí (ver registrarAuditoria en auditoria.js).
//
// No importa la configuración ni la conexión de la app: lo usan también los scripts, que se
// conectan con su propio cliente.

/** @typedef {import('./negocio.js').TransaccionPrisma} TransaccionPrisma */

/**
 * Acciones de la consola que no son de un negocio. Las que sí lo son usan las de la auditoría
 * (ACCIONES en auditoria.js), con la entidad "tenants".
 */
export const ACCIONES_CONSOLA = Object.freeze({
  CREAR_CUENTA_ZENDA: 'crear_cuenta_zenda',
  CAMBIAR_CUENTA_ZENDA: 'cambiar_cuenta_zenda',
  CREAR_PLAN: 'crear_plan',
  EDITAR_PLAN: 'editar_plan',
});

/**
 * Guarda un registro en el historial de la consola.
 * @param {Pick<TransaccionPrisma, 'historialZenda'>} tx Transacción del cambio.
 * @param {string} cuentaId Cuenta de Zenda que hizo el cambio.
 * @param {object} registro
 * @param {string} registro.accion Una de ACCIONES_CONSOLA, o de ACCIONES si es de un negocio.
 * @param {'planes' | 'tenants' | 'cuentas_zenda'} registro.entidad Tabla afectada.
 * @param {string} [registro.entidadId] La clave del plan, o el id del negocio o de la cuenta.
 * @param {Record<string, unknown>} [registro.detalle] Por ejemplo, lo que había antes y lo nuevo.
 */
export async function registrarEnHistorial(tx, cuentaId, { accion, entidad, entidadId, detalle }) {
  await tx.historialZenda.create({
    data: {
      cuentaId,
      accion,
      entidad,
      entidadId,
      // Prisma exige un tipo JSON; los Decimal se guardan como texto para no perder precisión.
      detalle: detalle ? JSON.parse(JSON.stringify(detalle)) : undefined,
    },
  });
}
