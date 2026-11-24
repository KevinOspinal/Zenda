// @ts-check
// Búsqueda de productos por páginas y por código, para catálogos grandes (SuperZenda): un
// supermercado tiene miles de productos y no se pueden mandar todos cada vez.
//
// La búsqueda no distingue tildes ni mayúsculas ("frijol" encuentra "Fríjol"). Se hace en
// PostgreSQL con translate(lower(...)), que no necesita extensiones; para unos miles de
// productos por negocio responde en milisegundos.
import { Prisma } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { conNegocio } from '../../lib/negocio.js';
import { sinTildes } from '../../lib/texto.js';
import { INCLUIR_EN_PRODUCTO, presentarProducto } from './codigosDeProductos.js';
import { normalizarPlu } from './menu.schemas.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */

/** Cuántas palabras del texto se buscan como máximo. */
const MAXIMO_PALABRAS = 8;

/**
 * Nombre y marca del producto en minúsculas y sin tildes, para compararlos con las palabras
 * buscadas (que pasan por `sinTildes`, que hace lo mismo). Es SQL fijo: no lleva nada que escriba el usuario.
 */
const NOMBRE_Y_MARCA_SIN_TILDES = Prisma.raw(
  "translate(lower(p.nombre || ' ' || coalesce(p.marca, '')), 'áéíóúüñàèìòù', 'aeiouunaeiou')",
);

/**
 * Escapa los comodines de LIKE (% y _) para que se busquen como letras.
 * @param {string} palabra
 */
function escaparComodines(palabra) {
  return palabra.replace(/[\\%_]/g, (caracter) => `\\${caracter}`);
}

/**
 * Condición SQL del texto buscado: todas sus palabras en el nombre o la marca, o el texto
 * exacto como código de barras o como PLU.
 * @param {string} texto
 */
function condicionDelTexto(texto) {
  const palabras = sinTildes(texto).split(/\s+/).filter(Boolean).slice(0, MAXIMO_PALABRAS);
  const enElNombre = Prisma.join(
    palabras.map(
      (palabra) =>
        Prisma.sql`${NOMBRE_Y_MARCA_SIN_TILDES} LIKE ${`%${escaparComodines(palabra)}%`}`,
    ),
    ' AND ',
  );
  const plu = /^\d{1,6}$/.test(texto) ? normalizarPlu(texto) : null;
  return Prisma.sql`(
    (${enElNombre})
    OR p.plu = ${plu}
    OR EXISTS (SELECT 1 FROM codigos_barras c WHERE c.producto_id = p.id AND c.codigo = ${texto})
  )`;
}

/**
 * Busca productos por páginas, ordenados por nombre.
 * @param {DatosSesion} sesion
 * @param {{ texto: string, categoriaId?: string, activo?: boolean, porAgotarse?: boolean,
 *   pagina: number, porPagina: number }} filtros
 */
export function buscarProductos(
  sesion,
  { texto, categoriaId, activo, porAgotarse, pagina, porPagina },
) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Armar las condiciones. RLS ya deja solo los productos del negocio.
    const condiciones = [Prisma.sql`TRUE`];
    if (categoriaId) condiciones.push(Prisma.sql`p.categoria_id = ${categoriaId}::uuid`);
    if (activo !== undefined) condiciones.push(Prisma.sql`p.activo = ${activo}`);
    if (porAgotarse) {
      condiciones.push(
        Prisma.sql`p.controla_stock AND p.stock_minimo IS NOT NULL AND p.stock <= p.stock_minimo`,
      );
    }
    if (texto) condiciones.push(condicionDelTexto(texto));
    const donde = Prisma.join(condiciones, ' AND ');

    // 2. Cuántos hay en total y cuáles van en esta página.
    const [{ total }] = /** @type {{ total: number }[]} */ (
      await tx.$queryRaw`SELECT count(*)::int AS total FROM productos p WHERE ${donde}`
    );
    const filas = /** @type {{ id: string }[]} */ (
      await tx.$queryRaw`
        SELECT p.id FROM productos p WHERE ${donde}
        ORDER BY p.nombre, p.id
        LIMIT ${porPagina} OFFSET ${(pagina - 1) * porPagina}`
    );

    // 3. Los productos completos, en el orden de la búsqueda.
    const ids = filas.map((fila) => fila.id);
    const encontrados = await tx.producto.findMany({
      where: { id: { in: ids } },
      include: INCLUIR_EN_PRODUCTO,
    });
    const porId = new Map(encontrados.map((producto) => [producto.id, producto]));
    const productos = ids
      .map((id) => porId.get(id))
      .filter((producto) => producto !== undefined)
      .map((producto) => presentarProducto(producto, sesion.rol));

    return { productos, total, pagina, porPagina, paginas: Math.ceil(total / porPagina) };
  });
}

/**
 * El producto que tiene un código de barras o, si no hay, el que tiene ese PLU. Es lo que usa
 * la caja al escanear.
 * @param {DatosSesion} sesion
 * @param {string} codigo
 * @throws {AppError} 404 PRODUCTO_NO_ENCONTRADO si ningún producto lo tiene.
 */
export function buscarPorCodigo(sesion, codigo) {
  return conNegocio(sesion.tenantId, async (tx) => {
    // 1. Por código de barras.
    const porCodigo = await tx.codigoBarras.findUnique({
      where: { tenantId_codigo: { tenantId: sesion.tenantId, codigo } },
      select: { productoId: true },
    });
    let productoId = porCodigo?.productoId;

    // 2. Por PLU de la balanza (de 1 a 6 dígitos, sin ceros a la izquierda).
    if (!productoId && /^\d{1,6}$/.test(codigo)) {
      const porPlu = await tx.producto.findUnique({
        where: { tenantId_plu: { tenantId: sesion.tenantId, plu: normalizarPlu(codigo) } },
        select: { id: true },
      });
      productoId = porPlu?.id;
    }

    const producto = productoId
      ? await tx.producto.findUnique({ where: { id: productoId }, include: INCLUIR_EN_PRODUCTO })
      : null;
    if (!producto) {
      throw new AppError(
        404,
        'PRODUCTO_NO_ENCONTRADO',
        `Ningún producto tiene el código ${codigo}`,
      );
    }
    return presentarProducto(producto, sesion.rol);
  });
}
