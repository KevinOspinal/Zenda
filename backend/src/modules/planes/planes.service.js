// @ts-check
// Catálogo de planes de Zenda: los planes que se ofrecen y los módulos que se pueden encender o
// apagar. La tabla planes es de Zenda, no de un negocio (no tiene RLS): se lee directo.
// Cada negocio ve solo los planes y los módulos de su tipo (restaurante o supermercado).
import { MODULOS_OPCIONALES, esModuloDelNicho } from '../../config/modulos.js';
import { prisma } from '../../lib/db.js';
import { tipoDelNegocio } from '../negocios/nichoDelNegocio.js';
import { ordenarModulos } from '../negocios/planDelNegocio.js';

/**
 * Los planes que se ofrecen al tipo del negocio (sin los archivados), en orden, y los módulos
 * opcionales de su tipo con su nombre y descripción, para mostrar qué trae cada plan.
 * @param {string} tenantId
 */
export async function obtenerCatalogo(tenantId) {
  const tipo = await tipoDelNegocio(prisma, tenantId);
  const planes = await prisma.plan.findMany({
    where: { archivado: false, tipoNegocio: tipo },
    orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    select: {
      clave: true,
      nombre: true,
      descripcion: true,
      precioMensual: true,
      precioAnual: true,
      maxUsuarios: true,
      maxCajas: true,
      modulos: true,
    },
  });
  return {
    planes: planes.map((plan) => ({ ...plan, modulos: ordenarModulos(plan.modulos) })),
    modulos: catalogoDeModulos().filter(({ clave }) => esModuloDelNicho(clave, tipo)),
  };
}

/** Los módulos opcionales con su clave, nombre, descripción y tipos de negocio, en orden. */
export function catalogoDeModulos() {
  return Object.entries(MODULOS_OPCIONALES).map(([clave, modulo]) => ({ clave, ...modulo }));
}
