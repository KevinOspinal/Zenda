// @ts-check
// Los proveedores de un supermercado (SuperZenda): a quién se le compra la mercancía, con su
// contacto y los días de crédito que da. Cada proveedor muestra cuánto se le debe.
//
// Un proveedor no se borra (sus compras lo nombran): se desactiva.
import { Prisma } from '@prisma/client';
import { aDecimal } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { hoyEnColombia, textoDeFecha } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */

/**
 * @typedef {object} DatosProveedor
 * @property {string} [nombre]
 * @property {string | null} [nit]
 * @property {string | null} [contacto]
 * @property {string | null} [telefono]
 * @property {number} [plazoDias]
 * @property {string | null} [notas]
 * @property {boolean} [activo]
 */

/**
 * Los proveedores en orden alfabético, cada uno con lo que se le debe: `porPagar` (la suma de
 * los saldos), cuántas compras tiene sin pagar, cuánto de eso ya venció y el próximo
 * vencimiento.
 * @param {DatosSesion} sesion
 * @param {{ activo?: boolean }} filtros
 */
export function listarProveedores(sesion, { activo }) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const proveedores = await tx.proveedor.findMany({
      where: activo === undefined ? {} : { activo },
      orderBy: { nombre: 'asc' },
      include: {
        compras: {
          where: { saldo: { gt: 0 } },
          select: { saldo: true, venceEl: true },
        },
      },
    });
    return proveedores.map(({ compras, ...proveedor }) => ({
      ...proveedor,
      ...cuentaPorPagar(compras),
    }));
  });
}

/**
 * Lo que se le debe a un proveedor, según sus compras con saldo.
 * @param {{ saldo: import('@prisma/client').Prisma.Decimal, venceEl: Date | null }[]} compras
 */
export function cuentaPorPagar(compras) {
  const hoy = hoyEnColombia();
  let porPagar = aDecimal(0);
  let vencido = aDecimal(0);
  /** @type {string | null} */
  let proximoVencimiento = null;
  for (const compra of compras) {
    porPagar = porPagar.plus(compra.saldo);
    if (!compra.venceEl) continue;
    const vence = textoDeFecha(compra.venceEl);
    if (vence < hoy) vencido = vencido.plus(compra.saldo);
    else if (!proximoVencimiento || vence < proximoVencimiento) proximoVencimiento = vence;
  }
  return {
    porPagar: porPagar.toFixed(2),
    comprasPorPagar: compras.length,
    vencido: vencido.toFixed(2),
    proximoVencimiento,
  };
}

/**
 * Crea un proveedor.
 * @param {DatosSesion} sesion
 * @param {Omit<DatosProveedor, 'activo'> & { nombre: string }} datos
 * @throws {AppError} 409 PROVEEDOR_YA_EXISTE.
 */
export async function crearProveedor(sesion, datos) {
  try {
    return await conNegocio(sesion.tenantId, (tx) =>
      tx.proveedor.create({ data: { ...datos, tenantId: sesion.tenantId } }),
    );
  } catch (error) {
    throw errorSiElNombreExiste(error);
  }
}

/**
 * Cambia los datos de un proveedor, o lo activa o desactiva. Cambiar el plazo no cambia el
 * vencimiento de las compras que ya se registraron.
 * @param {DatosSesion} sesion
 * @param {string} id
 * @param {DatosProveedor} datos
 * @throws {AppError} 404 PROVEEDOR_NO_ENCONTRADO; 409 PROVEEDOR_YA_EXISTE.
 */
export async function actualizarProveedor(sesion, id, datos) {
  try {
    return await conNegocio(sesion.tenantId, async (tx) => {
      // RLS deja ver solo los del negocio: uno de otro negocio "no existe".
      const proveedor = await tx.proveedor.findUnique({ where: { id }, select: { id: true } });
      if (!proveedor) throw errorProveedorNoEncontrado();
      return tx.proveedor.update({ where: { id }, data: datos });
    });
  } catch (error) {
    throw errorSiElNombreExiste(error);
  }
}

/** Error de un proveedor que no existe en el negocio. */
export function errorProveedorNoEncontrado() {
  return new AppError(404, 'PROVEEDOR_NO_ENCONTRADO', 'El proveedor no existe');
}

/**
 * Traduce el error del índice único del nombre; cualquier otro error sigue igual.
 * @param {unknown} error
 */
function errorSiElNombreExiste(error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new AppError(409, 'PROVEEDOR_YA_EXISTE', 'Ya hay un proveedor con ese nombre');
  }
  return error;
}
