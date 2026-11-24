// @ts-check
// Registro de un negocio nuevo con la cuenta de quien lo registra, y consulta y cambio de su
// configuración.
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { IMPUESTO_POR_REGIMEN, facturaElectronica } from '../../config/impuestos.js';
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { hashearContrasena } from '../../lib/contrasenas.js';
import { AppError } from '../../lib/errors.js';
import { aDecimal } from '../../lib/dinero.js';
import { conNegocio } from '../../lib/negocio.js';
import { crearSesion } from '../auth/auth.service.js';
import { exigirRegimenDelNicho } from './nichoDelNegocio.js';
import { CAMPOS_SUSCRIPCION, presentarConSuscripcion } from './suscripcion.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */

/** Datos del negocio que se entregan al cliente del API. */
export const DATOS_NEGOCIO = /** @type {const} */ ({
  id: true,
  nombre: true,
  nit: true,
  ciudad: true,
  regimenImpuesto: true,
  propinaSugerida: true,
  valorDomicilio: true,
  direccion: true,
  telefono: true,
  pieRecibo: true,
  llaveBreB: true,
  qrBreB: true,
  balanzaDigitosPlu: true,
  pesosPorPunto: true,
  valorDelPunto: true,
  ...CAMPOS_SUSCRIPCION,
});

/** @typedef {import('../../config/impuestos.js').RegimenImpuesto} RegimenImpuesto */
/** @typedef {import('./suscripcion.js').DatosSuscripcion} DatosSuscripcion */

/**
 * Datos del negocio para el cliente del API:
 * - si factura electrónicamente: uno no responsable de IVA ni del impuesto al consumo no lo
 *   hace y entrega recibo de venta;
 * - su suscripción a Zenda (plan, ajustes y estado ya calculado), sus módulos activos y su
 *   límite de usuarios (ver suscripcion.js).
 * @template {{ regimenImpuesto: RegimenImpuesto }} T
 * @param {T & DatosSuscripcion} registro
 */
export function presentarNegocio(registro) {
  return {
    ...presentarConSuscripcion(registro),
    facturaElectronica: facturaElectronica(registro.regimenImpuesto),
  };
}

/**
 * Indica si el registro público está abierto. Si la variable REGISTRO_HABILITADO no se
 * definió, está abierto en desarrollo y en pruebas, y cerrado en producción.
 * @param {{ REGISTRO_HABILITADO?: boolean, NODE_ENV: string }} configuracion
 */
export function registroHabilitado(configuracion = env) {
  return configuracion.REGISTRO_HABILITADO ?? configuracion.NODE_ENV !== 'production';
}

/**
 * Crea el negocio y la cuenta de quien lo registra en una sola transacción (si algo falla, no
 * queda nada a medias) y entrega su sesión iniciada.
 *
 * Quien registra es el equipo de Zenda (en producción el registro está cerrado y solo se abre
 * para registrar a un cliente), así que su cuenta queda como administrador de Zenda. El dueño
 * del restaurante se crea después desde Usuarios.
 *
 * @param {{
 *   negocio: { nombre: string, nit: string, ciudad?: string,
 *     regimenImpuesto: 'responsable_inc' | 'franquicia_iva' | 'no_responsable' },
 *   cuenta: { nombre: string, email: string, contrasena: string },
 * }} datos
 * @throws {AppError} 403 si el registro está cerrado; 409 si el NIT ya está registrado.
 */
export async function registrarNegocio({ negocio, cuenta }) {
  if (!registroHabilitado()) {
    throw new AppError(
      403,
      'REGISTRO_DESHABILITADO',
      'El registro de negocios nuevos no está disponible',
    );
  }

  // 1. El hash va fuera de la transacción: argon2 es lento a propósito.
  const passwordHash = await hashearContrasena(cuenta.contrasena);

  // 2. El id se genera aquí porque hay que fijar el negocio activo antes de crearlo (RLS).
  const tenantId = randomUUID();

  try {
    return await conNegocio(tenantId, async (tx) => {
      const creado = await tx.tenant.create({
        data: { id: tenantId, ...negocio },
        select: DATOS_NEGOCIO,
      });
      const usuario = await tx.usuario.create({
        data: {
          tenantId,
          nombre: cuenta.nombre,
          email: cuenta.email,
          passwordHash,
          rol: 'administrador_zenda',
        },
      });

      // 3. La cuenta queda con la sesión iniciada para empezar a configurar el negocio. El
      //    negocio empieza con 1 mes de prueba (valor por defecto de la base).
      const sesion = await crearSesion(tx, usuario);
      return { negocio: presentarNegocio(creado), ...sesion };
    });
  } catch (error) {
    // El NIT es único en todo el sistema.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'NIT_YA_REGISTRADO', 'Ya existe un negocio registrado con ese NIT');
    }
    throw error;
  }
}

/**
 * Datos y configuración del negocio de la sesión.
 * @param {DatosSesion} sesion
 */
export function obtenerNegocioActual(sesion) {
  return conNegocio(sesion.tenantId, async (tx) =>
    presentarNegocio(
      await tx.tenant.findUniqueOrThrow({ where: { id: sesion.tenantId }, select: DATOS_NEGOCIO }),
    ),
  );
}

/** Cada valor configurable y la acción con la que su cambio queda en la auditoría. */
const CAMBIOS_AUDITADOS = /** @type {const} */ ([
  ['propinaSugerida', ACCIONES.CAMBIAR_PROPINA_SUGERIDA],
  ['valorDomicilio', ACCIONES.CAMBIAR_VALOR_DOMICILIO],
]);

/**
 * Cambia la configuración del negocio: propina sugerida, valor del domicilio, régimen de
 * impuestos, datos del recibo y cobro por Bre-B. La propina, el domicilio, el régimen y el
 * cobro por Bre-B quedan en la auditoría con el valor anterior. Un régimen nuevo cambia el
 * impuesto de los productos y de las opciones (ver ajustarImpuestos); las ventas pasadas y lo que ya
 * se pidió no cambian.
 * En un supermercado (SuperZenda) no hay propina: la sugerida no puede ser mayor que 0. Las
 * etiquetas de la balanza son solo de los supermercados.
 * @param {DatosSesion} sesion
 * @param {{ propinaSugerida?: string, valorDomicilio?: string,
 *   regimenImpuesto?: RegimenImpuesto, direccion?: string | null, telefono?: string | null,
 *   pieRecibo?: string | null, llaveBreB?: string | null, qrBreB?: string | null,
 *   balanzaDigitosPlu?: number, pesosPorPunto?: string | null, valorDelPunto?: string | null }} datos
 */
export function actualizarNegocioActual(sesion, datos) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Leer los valores anteriores para la auditoría.
    const anterior = await tx.tenant.findUniqueOrThrow({
      where: { id: sesion.tenantId },
      select: {
        propinaSugerida: true,
        valorDomicilio: true,
        regimenImpuesto: true,
        llaveBreB: true,
        qrBreB: true,
        tipoNegocio: true,
      },
    });

    // 2. En un supermercado no hay propina (la sugerida se queda en 0) ni impuesto al consumo.
    if (datos.regimenImpuesto) exigirRegimenDelNicho(datos.regimenImpuesto, anterior.tipoNegocio);
    if (
      anterior.tipoNegocio === 'supermercado' &&
      aDecimal(datos.propinaSugerida ?? 0).greaterThan(0)
    ) {
      throw new AppError(422, 'PROPINA_NO_APLICA', 'En SuperZenda no se sugiere propina');
    }
    if (
      anterior.tipoNegocio === 'restaurante' &&
      (datos.pesosPorPunto !== undefined || datos.valorDelPunto !== undefined)
    ) {
      throw new AppError(
        422,
        'PUNTOS_NO_APLICA',
        'Los puntos por compra son de SuperZenda: un restaurante no los usa',
      );
    }
    if (anterior.tipoNegocio === 'restaurante' && datos.balanzaDigitosPlu !== undefined) {
      throw new AppError(
        422,
        'BALANZA_NO_APLICA',
        'Las etiquetas de la balanza son de SuperZenda: un restaurante no las usa',
      );
    }

    // 3. Guardar el cambio.
    const negocio = await tx.tenant.update({
      where: { id: sesion.tenantId },
      data: datos,
      select: DATOS_NEGOCIO,
    });

    // 4. Registrar en la auditoría los valores que cambiaron.
    for (const [campo, accion] of CAMBIOS_AUDITADOS) {
      if (anterior[campo].equals(negocio[campo])) continue;
      await registrarAuditoria(tx, sesion, {
        accion,
        entidad: 'tenants',
        entidadId: sesion.tenantId,
        detalle: { anterior: anterior[campo], nuevo: negocio[campo] },
      });
    }

    // 5. La llave o el QR de Bre-B: es por donde entra la plata de las transferencias. Si
    //    alguien los cambia por los suyos, debe quedar quién fue y qué había antes.
    const detalleBreB = cambiosDeBreB(anterior, negocio);
    if (detalleBreB) {
      await registrarAuditoria(tx, sesion, {
        accion: ACCIONES.CAMBIAR_COBRO_BRE_B,
        entidad: 'tenants',
        entidadId: sesion.tenantId,
        detalle: detalleBreB,
      });
    }

    // 6. Un régimen nuevo cambia el impuesto de los productos.
    if (anterior.regimenImpuesto !== negocio.regimenImpuesto) {
      const productosActualizados = await ajustarImpuestos(
        tx.producto,
        anterior.regimenImpuesto,
        negocio.regimenImpuesto,
      );
      // Las opciones con precio (adiciones) tienen su propio impuesto: siguen la misma regla.
      const opcionesActualizadas = await ajustarImpuestos(
        tx.opcion,
        anterior.regimenImpuesto,
        negocio.regimenImpuesto,
      );
      await registrarAuditoria(tx, sesion, {
        accion: ACCIONES.CAMBIAR_REGIMEN_IMPUESTO,
        entidad: 'tenants',
        entidadId: sesion.tenantId,
        detalle: {
          anterior: anterior.regimenImpuesto,
          nuevo: negocio.regimenImpuesto,
          productosActualizados,
          opcionesActualizadas,
        },
      });
    }
    return presentarNegocio(negocio);
  });
}

/**
 * Lo que cambió del cobro por Bre-B, para la auditoría: solo los datos que cambiaron, con el
 * valor anterior y el nuevo. null si no cambió nada.
 * @param {{ llaveBreB: string | null, qrBreB: string | null }} anterior
 * @param {{ llaveBreB: string | null, qrBreB: string | null }} nuevo
 */
function cambiosDeBreB(anterior, nuevo) {
  /** @type {Record<string, string | null>} */
  const detalle = {};
  if (anterior.llaveBreB !== nuevo.llaveBreB) {
    detalle.llaveAnterior = anterior.llaveBreB;
    detalle.llaveNueva = nuevo.llaveBreB;
  }
  if (anterior.qrBreB !== nuevo.qrBreB) {
    detalle.qrAnterior = anterior.qrBreB;
    detalle.qrNuevo = nuevo.qrBreB;
  }
  return Object.keys(detalle).length ? detalle : null;
}

/**
 * Ajusta el impuesto de los productos (o de las opciones) al régimen nuevo.
 * ⚠️ Regla para validar con un contador.
 * - No responsable: ninguno lleva impuesto.
 * - De no responsable a INC o IVA: todos llevan el impuesto del régimen; el dueño revisa
 *   después los que no lo causan (por ejemplo, alimentos que se venden sin preparación).
 * - Entre INC e IVA: los que llevaban el impuesto anterior pasan al nuevo; los exentos siguen.
 * @param {{ updateMany: (argumentos: { where: object, data: object }) => Promise<{ count: number }> }} tabla
 *   `tx.producto` o `tx.opcion`.
 * @param {RegimenImpuesto} anterior
 * @param {RegimenImpuesto} nuevo
 * @returns {Promise<number>} Cuántos cambiaron.
 */
async function ajustarImpuestos(tabla, anterior, nuevo) {
  const impuestoNuevo = IMPUESTO_POR_REGIMEN[nuevo];
  if (!impuestoNuevo) {
    const { count } = await tabla.updateMany({
      where: { tipoImpuesto: { not: 'exento' } },
      data: { tipoImpuesto: 'exento' },
    });
    return count;
  }
  const impuestoAnterior = IMPUESTO_POR_REGIMEN[anterior];
  const { count } = await tabla.updateMany({
    where: impuestoAnterior ? { tipoImpuesto: impuestoAnterior } : {},
    data: { tipoImpuesto: impuestoNuevo },
  });
  return count;
}
