// @ts-check
// Códigos de barras y PLU de los productos (SuperZenda): que un código no sea de dos productos
// del negocio, guardar la lista de códigos de un producto y cómo se le muestra un producto a
// cada rol (el costo solo lo ven quienes editan el menú).
import { AppError } from '../../lib/errors.js';

/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('../../config/roles.js').Rol} Rol */

/** Roles que ven el costo de los productos (y con él, el margen). El cajero no. */
export const VEN_COSTOS = Object.freeze(
  /** @type {Rol[]} */ (['administrador_zenda', 'dueno', 'administrador']),
);

/** Lo que se incluye al leer un producto: sus grupos de opciones y sus códigos, en orden. */
export const INCLUIR_EN_PRODUCTO = /** @type {const} */ ({
  grupos: { orderBy: { orden: 'asc' }, select: { grupoId: true } },
  codigos: { orderBy: { codigo: 'asc' }, select: { codigo: true } },
});

/**
 * Producto para el cliente del API: `gruposOpciones` son los ids de sus grupos, en orden, y
 * `codigos` sus códigos de barras. El costo se quita si el rol no lo puede ver.
 * @template {{ grupos: { grupoId: string }[], codigos: { codigo: string }[], costo?: unknown }} T
 * @param {T} producto
 * @param {Rol} rol
 */
export function presentarProducto({ grupos, codigos, ...producto }, rol) {
  const presentado = {
    ...producto,
    gruposOpciones: grupos.map((grupo) => grupo.grupoId),
    codigos: codigos.map((codigo) => codigo.codigo),
  };
  if (!VEN_COSTOS.includes(rol)) delete presentado.costo;
  return presentado;
}

/**
 * Comprueba que los códigos de barras y el PLU no sean de otro producto del negocio, para
 * responder con el nombre de ese producto (y no con un 409 genérico de la base).
 * @param {TransaccionPrisma} tx
 * @param {{ codigos?: string[], plu?: string | null, productoId?: string }} datos productoId:
 *   el producto que se edita (sus propios códigos no cuentan).
 * @throws {AppError} 409 CODIGO_EN_USO o PLU_EN_USO.
 */
export async function validarCodigosLibres(tx, { codigos = [], plu, productoId }) {
  // 1. Códigos de barras.
  if (codigos.length > 0) {
    const ocupado = await tx.codigoBarras.findFirst({
      where: {
        codigo: { in: codigos },
        ...(productoId ? { productoId: { not: productoId } } : {}),
      },
      select: { codigo: true, producto: { select: { nombre: true } } },
    });
    if (ocupado) {
      throw new AppError(
        409,
        'CODIGO_EN_USO',
        `El código ${ocupado.codigo} ya es de "${ocupado.producto.nombre}"`,
      );
    }
  }

  // 2. PLU de la balanza.
  if (plu) {
    const ocupado = await tx.producto.findFirst({
      where: { plu, ...(productoId ? { id: { not: productoId } } : {}) },
      select: { nombre: true },
    });
    if (ocupado) {
      throw new AppError(409, 'PLU_EN_USO', `El PLU ${plu} ya es de "${ocupado.nombre}"`);
    }
  }
}

/**
 * Deja los códigos de barras de un producto exactamente como la lista: borra los que ya no
 * están y crea los nuevos.
 * @param {TransaccionPrisma} tx
 * @param {{ tenantId: string, productoId: string, codigos: string[] }} datos
 */
export async function reemplazarCodigos(tx, { tenantId, productoId, codigos }) {
  // 1. Quitar los que ya no están en la lista.
  await tx.codigoBarras.deleteMany({ where: { productoId, codigo: { notIn: codigos } } });

  // 2. Crear los que faltan. Los que el producto ya tenía se quedan como estaban.
  const actuales = await tx.codigoBarras.findMany({
    where: { productoId },
    select: { codigo: true },
  });
  const yaTiene = new Set(actuales.map((actual) => actual.codigo));
  const nuevos = codigos.filter((codigo) => !yaTiene.has(codigo));
  if (nuevos.length === 0) return;
  await tx.codigoBarras.createMany({
    data: nuevos.map((codigo) => ({ tenantId, productoId, codigo })),
  });
}
