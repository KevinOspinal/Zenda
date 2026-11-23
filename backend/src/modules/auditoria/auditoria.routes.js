// @ts-check
// Consulta de la auditoría: quién cambió precios, anuló ventas, cerró la caja o ajustó
// el inventario, y cuándo. Solo la ven el dueño y el administrador de Zenda. Los registros
// nunca se editan ni se borran.
//
// Consultarla requiere el módulo de auditoría en el plan del negocio. Se registra siempre,
// lo traiga o no: si el negocio lo enciende después, encuentra lo que pasó antes.
//
// Módulo pequeño: la ruta, la validación y la consulta están juntas en este archivo.
import { Router } from 'express';
import { z } from 'zod';
import { ACCIONES } from '../../lib/auditoria.js';
import { inicioDelDia, rangoDeDias } from '../../lib/fechas.js';
import { conNegocio } from '../../lib/negocio.js';
import { autenticar, obtenerSesion, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { validar } from '../../middlewares/validar.js';

/** GET /auditoria?accion=anular_venta&desde=2026-10-01&hasta=2026-10-31 */
export const esquemaFiltrosAuditoria = z.object({
  accion: z.enum(/** @type {[string, ...string[]]} */ (Object.values(ACCIONES))).optional(),
  // Fechas en formato AAAA-MM-DD; "hasta" incluye todo ese día.
  desde: z.iso.date('use el formato AAAA-MM-DD').optional(),
  hasta: z.iso.date('use el formato AAAA-MM-DD').optional(),
});

export const rutasAuditoria = Router();
rutasAuditoria.use(
  autenticar,
  permitirRoles('administrador_zenda', 'dueno'),
  exigirModulo('auditoria'),
);

rutasAuditoria.get('/', validar({ query: esquemaFiltrosAuditoria }), async (_req, res) => {
  const { accion, desde, hasta } = res.locals.entrada.query;
  const sesion = obtenerSesion(res);

  const registros = await conNegocio(sesion.tenantId, (tx) =>
    tx.auditoria.findMany({
      where: {
        accion,
        // Días en hora de Colombia; "hasta" incluye todo ese día.
        fecha: {
          gte: desde ? inicioDelDia(desde) : undefined,
          lt: hasta ? rangoDeDias(hasta, hasta).fin : undefined,
        },
      },
      orderBy: { fecha: 'desc' },
      take: 200,
      // Quién lo hizo: un usuario del negocio, o una cuenta de Zenda desde la consola.
      include: {
        usuario: { select: { id: true, nombre: true, rol: true } },
        cuentaZenda: { select: { nombre: true } },
      },
    }),
  );

  res.json(registros);
});
