// @ts-check
// Registro de acciones sensibles en la tabla `auditoria` (solo admite inserciones).
//
// Se registra dentro de la misma transacción que el cambio: si el cambio se deshace,
// el registro de auditoría también, y nunca queda un cambio sin su registro.
//
// Quien hace el cambio es un usuario del negocio o una cuenta de Zenda desde la consola. Lo que
// hace una cuenta de Zenda queda también en el historial de la consola.
import { registrarEnHistorial } from './historialZenda.js';

/** @typedef {import('./negocio.js').TransaccionPrisma} TransaccionPrisma */

/**
 * Quién hizo el cambio, y en qué negocio: un usuario del negocio (su sesión sirve) o una cuenta
 * de Zenda desde la consola.
 * @typedef {{ tenantId: string, usuarioId: string }
 *   | { tenantId: string, cuentaZendaId: string }} AutorDeAuditoria
 */

/**
 * Acciones que se auditan. Usar siempre estas constantes para poder buscarlas después.
 */
export const ACCIONES = Object.freeze({
  CAMBIAR_PRECIO: 'cambiar_precio',
  // Muchos precios a la vez (SuperZenda): el detalle trae cada precio anterior y el nuevo.
  CAMBIAR_PRECIOS_EN_BLOQUE: 'cambiar_precios_en_bloque',
  // Productos creados o actualizados desde un Excel.
  IMPORTAR_PRODUCTOS: 'importar_productos',
  ANULAR_VENTA: 'anular_venta',
  // SuperZenda: productos que el cliente devolvió (o cambió) de una venta cobrada.
  DEVOLVER_PRODUCTOS: 'devolver_productos',
  // Caja rápida (SuperZenda): lo que se quitó de una venta antes de cobrarla, o la venta que se
  // canceló, con quién lo autorizó con su PIN.
  QUITAR_PRODUCTO_DE_VENTA: 'quitar_producto_de_venta',
  CANCELAR_VENTA: 'cancelar_venta',
  // Alguien creó o cambió su PIN de autorización.
  CAMBIAR_PIN: 'cambiar_pin',
  CERRAR_CAJA: 'cerrar_caja',
  // Efectivo de una caja que no es una venta (SuperZenda): lo que se saca para guardarlo, lo
  // que se paga con él y el cajón que se abre sin vender, con quién lo autorizó.
  RETIRO_DE_CAJA: 'retiro_de_caja',
  EGRESO_DE_CAJA: 'egreso_de_caja',
  ABRIR_CAJON: 'abrir_cajon',
  AJUSTAR_INVENTARIO: 'ajustar_inventario',
  // Inventario de SuperZenda: la mercancía que llega de un proveedor (con lo que costó), lo que
  // se le paga después, lo que se pierde (vencido, dañado) y lo que corrige un conteo.
  CREAR_COMPRA: 'crear_compra',
  // Promociones de SuperZenda.
  CREAR_PROMOCION: 'crear_promocion',
  EDITAR_PROMOCION: 'editar_promocion',
  ELIMINAR_PROMOCION: 'eliminar_promocion',
  PAGAR_PROVEEDOR: 'pagar_proveedor',
  REGISTRAR_MERMA: 'registrar_merma',
  CONTAR_INVENTARIO: 'contar_inventario',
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
  // Zenda creó el negocio con su dueño desde la consola.
  CREAR_NEGOCIO: 'crear_negocio',
});

/**
 * Guarda un registro de auditoría.
 * @param {TransaccionPrisma} tx Transacción del cambio que se audita.
 * @param {AutorDeAuditoria} autor Quién hizo el cambio y en qué negocio.
 * @param {object} registro
 * @param {string} registro.accion Una de `ACCIONES`.
 * @param {string} registro.entidad Tabla afectada, por ejemplo "productos".
 * @param {string} [registro.entidadId] Id del registro afectado.
 * @param {Record<string, unknown>} [registro.detalle] Datos útiles, por ejemplo el valor anterior y el nuevo.
 */
export async function registrarAuditoria(tx, autor, { accion, entidad, entidadId, detalle }) {
  const cuentaZendaId = 'cuentaZendaId' in autor ? autor.cuentaZendaId : undefined;
  await tx.auditoria.create({
    data: {
      tenantId: autor.tenantId,
      usuarioId: 'usuarioId' in autor ? autor.usuarioId : undefined,
      cuentaZendaId,
      accion,
      entidad,
      entidadId,
      // Prisma exige un tipo JSON; los Decimal se guardan como texto para no perder precisión.
      detalle: detalle ? JSON.parse(JSON.stringify(detalle)) : undefined,
    },
  });

  // Lo que hace una cuenta de Zenda dentro de un negocio queda también en el historial de la
  // consola, en la misma transacción.
  if (cuentaZendaId) {
    await registrarEnHistorial(tx, cuentaZendaId, {
      accion,
      entidad: 'tenants',
      entidadId: autor.tenantId,
      detalle: { ...(entidad === 'tenants' ? {} : { entidad, entidadId }), ...detalle },
    });
  }
}
