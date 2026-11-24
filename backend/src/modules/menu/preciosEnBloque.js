// @ts-check
// Cambio de precios en bloque: subir o bajar el precio de muchos productos a la vez (los de
// una categoría, los elegidos o todos), por porcentaje o por un valor en pesos, redondeado a
// 50, 100, 500 o 1.000 pesos. Primero se revisa cómo quedarían y luego se aplica.
import { Prisma } from '@prisma/client';
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { Decimal, aDecimal } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { conNegocio } from '../../lib/negocio.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('../../lib/dinero.js').ValorNumerico} ValorNumerico */

/**
 * @typedef {object} ReglaDePrecio
 * @property {'porcentaje' | 'valor'} forma
 * @property {string} cambio Porcentaje (10, -5) o pesos que se suman (500, -200).
 * @property {number} redondeo Múltiplo de pesos al que se redondea: 1, 50, 100, 500 o 1000.
 */

/** Cuántos cambios se devuelven en la respuesta (todos quedan en la auditoría). */
const CAMBIOS_EN_LA_RESPUESTA = 500;

/** Cuántos productos se actualizan en cada UPDATE. */
const PRODUCTOS_POR_LOTE = 1000;

/**
 * El precio nuevo de un producto según la regla, redondeado al múltiplo más cercano (la mitad
 * sube: con redondeo de 100, 5.650 queda en 5.700).
 * @param {ValorNumerico} precio Precio actual.
 * @param {ReglaDePrecio} regla
 */
export function precioNuevo(precio, { forma, cambio, redondeo }) {
  const actual = aDecimal(precio);
  const bruto =
    forma === 'porcentaje'
      ? actual.mul(aDecimal(cambio).div(100).plus(1))
      : actual.plus(aDecimal(cambio));
  return bruto.div(redondeo).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).mul(redondeo);
}

/**
 * Revisa o aplica un cambio de precios en bloque.
 * @param {DatosSesion} sesion
 * @param {ReglaDePrecio & { categoriaId?: string, productoIds?: string[], aplicar: boolean }} datos
 * @throws {AppError} 404 si la categoría o algún producto no existe; 422 PRECIO_INVALIDO si
 *   algún precio quedaría en $0 o menos.
 */
export function cambiarPreciosEnBloque(sesion, { categoriaId, productoIds, aplicar, ...regla }) {
  return conNegocio(
    sesion.tenantId,
    async (tx) => {
      // 1. Los productos a los que aplica: los de una categoría, los elegidos o todos.
      const { productos, categoria } = await productosDelCambio(tx, { categoriaId, productoIds });

      // 2. Calcular los precios nuevos. Los que no cambian (por el redondeo) no se tocan.
      const cambios = productos
        .map((producto) => ({
          id: producto.id,
          nombre: producto.nombre,
          precioAnterior: producto.precio,
          precioNuevo: precioNuevo(producto.precio, regla),
        }))
        .filter((cambio) => !cambio.precioNuevo.equals(cambio.precioAnterior));

      // 3. Ningún precio puede quedar en cero o negativo.
      const invalidos = cambios.filter((cambio) => cambio.precioNuevo.lessThanOrEqualTo(0));
      if (invalidos.length > 0) {
        throw new AppError(
          422,
          'PRECIO_INVALIDO',
          `El cambio deja ${invalidos.length} producto(s) en $0 o menos, por ejemplo "${invalidos[0].nombre}"`,
        );
      }

      // 4. Aplicar y dejar en la auditoría cada precio anterior y el nuevo.
      if (aplicar && cambios.length > 0) {
        await actualizarPrecios(tx, cambios);
        await registrarAuditoria(tx, sesion, {
          accion: ACCIONES.CAMBIAR_PRECIOS_EN_BLOQUE,
          entidad: 'productos',
          detalle: {
            ...regla,
            // El nombre y no el id: así se entiende en la auditoría.
            categoria,
            productos: cambios.length,
            cambios: cambios.map((cambio) => ({
              producto: cambio.nombre,
              precioAnterior: cambio.precioAnterior.toFixed(2),
              precioNuevo: cambio.precioNuevo.toFixed(2),
            })),
          },
        });
      }

      return {
        aplicado: aplicar && cambios.length > 0,
        revisados: productos.length,
        cambiados: cambios.length,
        cambios: cambios.slice(0, CAMBIOS_EN_LA_RESPUESTA).map((cambio) => ({
          id: cambio.id,
          nombre: cambio.nombre,
          precioAnterior: cambio.precioAnterior.toFixed(2),
          precioNuevo: cambio.precioNuevo.toFixed(2),
        })),
      };
    },
    { timeout: 60_000 },
  );
}

/**
 * Los productos de un cambio de precios, ordenados por nombre, y el nombre de la categoría si
 * el cambio es de una.
 * @param {TransaccionPrisma} tx
 * @param {{ categoriaId?: string, productoIds?: string[] }} filtro
 */
async function productosDelCambio(tx, { categoriaId, productoIds }) {
  /** @type {string | undefined} */
  let categoria;
  if (categoriaId) {
    const encontrada = await tx.categoria.findUnique({ where: { id: categoriaId } });
    if (!encontrada) throw new AppError(404, 'CATEGORIA_NO_ENCONTRADA', 'La categoría no existe');
    categoria = encontrada.nombre;
  }
  const productos = await tx.producto.findMany({
    where: categoriaId ? { categoriaId } : productoIds ? { id: { in: productoIds } } : {},
    orderBy: { nombre: 'asc' },
    select: { id: true, nombre: true, precio: true },
  });
  if (productoIds && productos.length !== new Set(productoIds).size) {
    throw new AppError(404, 'PRODUCTO_NO_ENCONTRADO', 'Uno de los productos no existe');
  }
  return { productos, categoria };
}

/**
 * Guarda los precios nuevos con un UPDATE por lote de productos (y no uno por producto).
 * RLS aplica igual: solo se actualizan los productos del negocio activo.
 * @param {TransaccionPrisma} tx
 * @param {{ id: string, precioNuevo: InstanceType<typeof Decimal> }[]} cambios
 */
async function actualizarPrecios(tx, cambios) {
  for (let inicio = 0; inicio < cambios.length; inicio += PRODUCTOS_POR_LOTE) {
    const lote = cambios.slice(inicio, inicio + PRODUCTOS_POR_LOTE);
    const valores = Prisma.join(
      lote.map(
        (cambio) => Prisma.sql`(${cambio.id}::uuid, ${cambio.precioNuevo.toFixed(2)}::numeric)`,
      ),
    );
    await tx.$executeRaw`
      UPDATE productos AS p SET precio = v.precio
      FROM (VALUES ${valores}) AS v(id, precio)
      WHERE p.id = v.id`;
  }
}
