// @ts-check
// Catálogo de planes de Zenda: los planes que se ofrecen y los módulos que se pueden encender o
// apagar. La tabla planes es de Zenda, no de un negocio (no tiene RLS): se lee directo.
import { MODULOS_OPCIONALES } from '../../config/modulos.js';
import { prisma } from '../../lib/db.js';
import { ordenarModulos } from '../negocios/planDelNegocio.js';

/**
 * Los planes que se ofrecen (sin los archivados), en orden, y los módulos opcionales con su
 * nombre y descripción, para mostrar qué trae cada plan.
 */
export async function obtenerCatalogo() {
  const planes = await prisma.plan.findMany({
    where: { archivado: false },
    orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
    select: {
      clave: true,
      nombre: true,
      descripcion: true,
      precioMensual: true,
      precioAnual: true,
      maxUsuarios: true,
      modulos: true,
    },
  });
  return {
    planes: planes.map((plan) => ({ ...plan, modulos: ordenarModulos(plan.modulos) })),
    modulos: catalogoDeModulos(),
  };
}

/** Los módulos opcionales con su clave, nombre y descripción, en orden. */
export function catalogoDeModulos() {
  return Object.entries(MODULOS_OPCIONALES).map(([clave, modulo]) => ({ clave, ...modulo }));
}
