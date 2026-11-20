// @ts-check
// Registro de acciones sensibles en la tabla `auditoria` (solo admite inserciones).
//
// Se registra dentro de la misma transacción que el cambio: si el cambio se deshace,
// el registro de auditoría también, y nunca queda un cambio sin su registro.

/** @typedef {import('./negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('./tokens.js').DatosSesion} DatosSesion */

/**
 * Acciones que se auditan. Usar siempre estas constantes para poder buscarlas después.
 */
export const ACCIONES = Object.freeze({
  CAMBIAR_PRECIO: 'cambiar_precio',
  ANULAR_VENTA: 'anular_venta',
  CERRAR_CAJA: 'cerrar_caja',
  AJUSTAR_INVENTARIO: 'ajustar_inventario',
  CREAR_USUARIO: 'crear_usuario',
  EDITAR_USUARIO: 'editar_usuario',
  RESTABLECER_CONTRASENA: 'restablecer_contrasena',
  CAMBIAR_CREDENCIALES_FACTURACION: 'cambiar_credenciales_facturacion',
  CAMBIAR_PROPINA_SUGERIDA: 'cambiar_propina_sugerida',
  CAMBIAR_VALOR_DOMICILIO: 'cambiar_valor_domicilio',
  CAMBIAR_REGIMEN_IMPUESTO: 'cambiar_regimen_impuesto',
  // La llave o el QR de Bre-B: es por donde entra la plata de las transferencias.
  CAMBIAR_COBRO_BRE_B: 'cambiar_cobro_bre_b',
  DAR_ACCESO_DOMICILIARIO: 'dar_acceso_domiciliario',
  QUITAR_ACCESO_DOMICILIARIO: 'quitar_acceso_domiciliario',
  LIQUIDAR_DOMICILIARIO: 'liquidar_domiciliario',
  // La suscripción del negocio a Zenda: la maneja solo el administrador de Zenda.
  REGISTRAR_PAGO_SUSCRIPCION: 'registrar_pago_suscripcion',
  CAMBIAR_SUSCRIPCION: 'cambiar_suscripcion',
});

/**
 * Guarda un registro de auditoría.
 * @param {TransaccionPrisma} tx Transacción del cambio que se audita.
 * @param {DatosSesion} sesion Usuario que hizo el cambio.
 * @param {object} registro
 * @param {string} registro.accion Una de `ACCIONES`.
 * @param {string} registro.entidad Tabla afectada, por ejemplo "productos".
 * @param {string} [registro.entidadId] Id del registro afectado.
 * @param {Record<string, unknown>} [registro.detalle] Datos útiles, por ejemplo el valor anterior y el nuevo.
 */
export async function registrarAuditoria(tx, sesion, { accion, entidad, entidadId, detalle }) {
  await tx.auditoria.create({
    data: {
      tenantId: sesion.tenantId,
      usuarioId: sesion.usuarioId,
      accion,
      entidad,
      entidadId,
      // Prisma exige un tipo JSON; los Decimal se guardan como texto para no perder precisión.
      detalle: detalle ? JSON.parse(JSON.stringify(detalle)) : undefined,
    },
  });
}
