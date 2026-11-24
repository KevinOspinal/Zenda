// @ts-check
// Las cajas físicas de un supermercado (SuperZenda): Caja 1, Caja 2... Cada equipo de caja
// elige la suya y cada turno es de una caja, así varias cajas venden al mismo tiempo y cada
// una cierra con su propio arqueo.
//
// Una caja no se borra (sus turnos la nombran): se desactiva. Cuántas activas puede tener el
// negocio lo dice su plan (ver limiteDeCajas.js).
import { Prisma } from '@prisma/client';
import { AppError } from '../../lib/errors.js';
import { conNegocio } from '../../lib/negocio.js';
import { exigirCupoDeCajas, limiteDeCajasDelNegocio } from './limiteDeCajas.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */

/**
 * Las cajas del negocio en orden, cada una con su turno abierto (sin montos: también las ve el
 * cajero que elige la caja de su equipo), y cuántas puede tener activas.
 * @param {DatosSesion} sesion
 */
export function listarCajas(sesion) {
  return conNegocio(sesion.tenantId, async (tx) => {
    const cajas = await tx.caja.findMany({
      orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      include: {
        turnos: {
          where: { cerradoEn: null },
          select: { id: true, abiertoEn: true, abiertoPor: { select: { id: true, nombre: true } } },
        },
      },
    });
    return {
      cajas: cajas.map(({ turnos, ...caja }) => ({ ...caja, turno: turnos[0] ?? null })),
      // Null = ilimitadas.
      limite: await limiteDeCajasDelNegocio(tx, sesion.tenantId),
      activas: cajas.filter((caja) => caja.activa).length,
    };
  });
}

/**
 * Crea una caja, si el plan tiene cupo.
 * @param {DatosSesion} sesion
 * @param {{ nombre: string, orden?: number }} datos
 * @throws {AppError} 409 CAJA_YA_EXISTE; 422 LIMITE_DE_CAJAS.
 */
export async function crearCaja(sesion, { nombre, orden }) {
  try {
    return await conNegocio(sesion.tenantId, async (tx) => {
      await exigirCupoDeCajas(tx, sesion.tenantId);
      // Si no se dice dónde va, queda de última.
      const ultima = await tx.caja.aggregate({ _max: { orden: true } });
      return tx.caja.create({
        data: {
          tenantId: sesion.tenantId,
          nombre,
          orden: orden ?? (ultima._max.orden ?? 0) + 1,
        },
      });
    });
  } catch (error) {
    throw errorSiElNombreExiste(error);
  }
}

/**
 * Cambia el nombre o el orden de una caja, o la activa o desactiva.
 * - No se desactiva una caja abierta: primero se cierra su turno.
 * - Volver a activarla necesita cupo en el plan.
 * @param {DatosSesion} sesion
 * @param {string} id
 * @param {{ nombre?: string, orden?: number, activa?: boolean }} datos
 * @throws {AppError} 404 CAJA_NO_ENCONTRADA; 409 CAJA_YA_EXISTE o CAJA_ABIERTA; 422
 *   LIMITE_DE_CAJAS.
 */
export async function actualizarCaja(sesion, id, datos) {
  try {
    return await conNegocio(sesion.tenantId, async (tx) => {
      // 1. La caja tiene que existir (RLS deja solo las de este negocio).
      const caja = await tx.caja.findUnique({ where: { id } });
      if (!caja) throw errorCajaNoEncontrada();

      // 2. Desactivar: que no tenga un turno abierto.
      if (datos.activa === false && caja.activa) {
        const abierto = await tx.turnoCaja.findFirst({
          where: { cajaId: id, cerradoEn: null },
          select: { id: true },
        });
        if (abierto) {
          throw new AppError(
            409,
            'CAJA_ABIERTA',
            `${caja.nombre} está abierta: ciérrala antes de desactivarla`,
          );
        }
      }

      // 3. Activar de nuevo: que el plan tenga cupo.
      if (datos.activa === true && !caja.activa) await exigirCupoDeCajas(tx, sesion.tenantId);

      return tx.caja.update({ where: { id }, data: datos });
    });
  } catch (error) {
    throw errorSiElNombreExiste(error);
  }
}

/** Error de una caja que no existe en el negocio. */
export function errorCajaNoEncontrada() {
  return new AppError(404, 'CAJA_NO_ENCONTRADA', 'La caja no existe');
}

/**
 * Traduce el error del índice único del nombre; cualquier otro error sigue igual.
 * @param {unknown} error
 */
function errorSiElNombreExiste(error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
    return new AppError(409, 'CAJA_YA_EXISTE', 'Ya hay una caja con ese nombre');
  }
  return error;
}
