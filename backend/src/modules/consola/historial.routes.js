// @ts-check
// Historial de la consola de Zenda (GET /plataforma/historial): qué hizo cada cuenta de Zenda y
// cuándo. Trae los planes creados y editados, los negocios creados, sus pagos y los cambios a
// su plan, y las cuentas de Zenda creadas o cambiadas con el script. Los registros nunca se
// editan ni se borran (ver prisma/rls.sql).
//
// Módulo pequeño: la ruta, la validación y la consulta están juntas en este archivo.
import { Router } from 'express';
import { z } from 'zod';
import { ACCIONES } from '../../lib/auditoria.js';
import { prisma } from '../../lib/db.js';
import { inicioDelDia, rangoDeDias } from '../../lib/fechas.js';
import { ACCIONES_CONSOLA } from '../../lib/historialZenda.js';
import { autenticarConsola, soloConConsola } from '../../middlewares/consola.js';
import { validar } from '../../middlewares/validar.js';

/** Cuántos registros trae como máximo (los más recientes). */
const MAXIMO_REGISTROS = 200;

/** Acciones que pueden quedar en el historial: las de la consola y las de un negocio. */
const ACCIONES_DEL_HISTORIAL = /** @type {[string, ...string[]]} */ ([
  ...Object.values(ACCIONES_CONSOLA),
  ...Object.values(ACCIONES),
]);

/** GET /plataforma/historial?entidad=tenants&entidadId=…&desde=2026-11-01 */
export const esquemaFiltrosHistorial = z.object({
  // Lo que se cambió: un plan, un negocio o una cuenta de Zenda.
  entidad: z.enum(['planes', 'tenants', 'cuentas_zenda'], 'entidad inválida').optional(),
  // La clave del plan, o el id del negocio o de la cuenta.
  entidadId: z.string().trim().min(1).max(64, 'máximo 64 caracteres').optional(),
  // Quién lo hizo.
  cuentaId: z.uuid('id de cuenta inválido').optional(),
  accion: z.enum(ACCIONES_DEL_HISTORIAL, 'acción inválida').optional(),
  // Fechas en formato AAAA-MM-DD, en hora de Colombia; "hasta" incluye todo ese día.
  desde: z.iso.date('use el formato AAAA-MM-DD').optional(),
  hasta: z.iso.date('use el formato AAAA-MM-DD').optional(),
});

export const rutasHistorialConsola = Router();
rutasHistorialConsola.use(soloConConsola, autenticarConsola);

// GET /plataforma/historial → { registros }, de lo más reciente a lo más antiguo.
rutasHistorialConsola.get('/', validar({ query: esquemaFiltrosHistorial }), async (_req, res) => {
  const { entidad, entidadId, cuentaId, accion, desde, hasta } = res.locals.entrada.query;

  const registros = await prisma.historialZenda.findMany({
    where: {
      entidad,
      entidadId,
      cuentaId,
      accion,
      fecha: {
        gte: desde ? inicioDelDia(desde) : undefined,
        lt: hasta ? rangoDeDias(hasta, hasta).fin : undefined,
      },
    },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    take: MAXIMO_REGISTROS,
    select: {
      id: true,
      fecha: true,
      accion: true,
      entidad: true,
      entidadId: true,
      detalle: true,
      cuenta: { select: { id: true, nombre: true } },
    },
  });

  const nombres = await nombresDeLoAfectado(registros);
  res.json({
    registros: registros.map((registro) => ({
      ...registro,
      // El nombre del negocio, del plan o de la cuenta; null si ya no existe.
      entidadNombre: nombres.get(`${registro.entidad}:${registro.entidadId}`) ?? null,
    })),
  });
});

/**
 * Nombre de cada negocio, plan o cuenta de Zenda que aparece en los registros, con la llave
 * "entidad:entidadId". Una consulta por tabla, no una por registro.
 * @param {{ entidad: string, entidadId: string | null }[]} registros
 * @returns {Promise<Map<string, string>>}
 */
async function nombresDeLoAfectado(registros) {
  /** @param {string} entidad */
  const idsDe = (entidad) => [
    ...new Set(
      registros
        .filter((registro) => registro.entidad === entidad && registro.entidadId)
        .map((registro) => /** @type {string} */ (registro.entidadId)),
    ),
  ];

  const [negocios, planes, cuentas] = await Promise.all([
    prisma.tenant.findMany({
      where: { id: { in: idsDe('tenants') } },
      select: { id: true, nombre: true },
    }),
    prisma.plan.findMany({
      where: { clave: { in: idsDe('planes') } },
      select: { clave: true, nombre: true },
    }),
    prisma.cuentaZenda.findMany({
      where: { id: { in: idsDe('cuentas_zenda') } },
      select: { id: true, nombre: true },
    }),
  ]);

  return new Map([
    ...negocios.map(({ id, nombre }) => /** @type {const} */ ([`tenants:${id}`, nombre])),
    ...planes.map(({ clave, nombre }) => /** @type {const} */ ([`planes:${clave}`, nombre])),
    ...cuentas.map(({ id, nombre }) => /** @type {const} */ ([`cuentas_zenda:${id}`, nombre])),
  ]);
}
