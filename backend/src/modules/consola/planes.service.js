// @ts-check
// Los planes en la consola de Zenda: ver todos (también los archivados), crear uno y editarlo.
//
// La tabla planes es de Zenda (sin RLS) y se lee directo. Lo que se cambia en un plan (sus
// módulos, su límite de usuarios, sus precios) les llega a todos los negocios que lo tienen.
// Los ajustes de cada negocio (su plan personalizado) no se tocan: se guardan como diferencia
// con su plan, así que lo que se acordó con cada uno se conserva.
import { Prisma } from '@prisma/client';
import { PLAN_INICIAL } from '../../config/nichos.js';
import { prisma } from '../../lib/db.js';
import { aDecimal } from '../../lib/dinero.js';
import { AppError } from '../../lib/errors.js';
import { ACCIONES_CONSOLA, registrarEnHistorial } from '../../lib/historialZenda.js';
import {
  errorCajasSoloEnSupermercados,
  exigirModulosDelNicho,
} from '../negocios/nichoDelNegocio.js';
import { ordenarModulos } from '../negocios/planDelNegocio.js';
import { CAMPOS_SUSCRIPCION, presentarConSuscripcion } from '../negocios/suscripcion.js';
import { catalogoDeModulos } from '../planes/planes.service.js';

/**
 * Los planes que reciben los negocios nuevos de cada tipo (ver PLAN_INICIAL; el de los
 * restaurantes es el valor por defecto de tenants.plan, en prisma/schema.prisma). No se pueden
 * archivar: los negocios nuevos quedarían con un plan que ya no se ofrece.
 */
const PLANES_INICIALES = new Set(Object.values(PLAN_INICIAL));

/** Lo que la consola lee de cada plan, con cuántos negocios lo tienen. */
const CAMPOS_DEL_PLAN = /** @type {const} */ ({
  clave: true,
  nombre: true,
  tipoNegocio: true,
  descripcion: true,
  precioMensual: true,
  precioAnual: true,
  maxUsuarios: true,
  maxCajas: true,
  modulos: true,
  archivado: true,
  orden: true,
  creadoEn: true,
  actualizadoEn: true,
  _count: { select: { negocios: true } },
});

/**
 * Campos del plan que ven los negocios que lo tienen (llegan en su suscripción): si cambia
 * alguno, se les avisa en vivo.
 */
const CAMPOS_QUE_VEN_LOS_NEGOCIOS = /** @type {const} */ ([
  'nombre',
  'precioMensual',
  'precioAnual',
  'maxUsuarios',
  'maxCajas',
  'modulos',
]);

/** Lo que se guarda del plan en el historial al crearlo. */
const CAMPOS_DEL_HISTORIAL = [
  'clave',
  'nombre',
  'tipoNegocio',
  'descripcion',
  'precioMensual',
  'precioAnual',
  'maxUsuarios',
  'maxCajas',
  'modulos',
  'orden',
];

/**
 * @typedef {object} CambiosDelPlan
 * @property {string} [nombre]
 * @property {string | null} [descripcion]
 * @property {string} [precioMensual]
 * @property {string} [precioAnual]
 * @property {number | null} [maxUsuarios]
 * @property {number | null} [maxCajas]
 * @property {string[]} [modulos]
 * @property {number} [orden]
 * @property {boolean} [archivado]
 */

/**
 * Todos los planes, también los archivados (van al final), con cuántos negocios tiene cada uno,
 * y los módulos opcionales que se les pueden poner.
 */
export async function listarPlanes() {
  const planes = await prisma.plan.findMany({
    select: CAMPOS_DEL_PLAN,
    orderBy: [{ archivado: 'asc' }, { orden: 'asc' }, { nombre: 'asc' }],
  });
  return { planes: planes.map(presentarPlan), modulos: catalogoDeModulos() };
}

/**
 * Crea un plan para un tipo de negocio. Queda en el historial de la consola.
 * @param {string} cuentaZendaId Quién lo crea.
 * @param {Omit<CambiosDelPlan, 'archivado'> & { clave: string, nombre: string,
 *   tipoNegocio: import('../../config/nichos.js').TipoNegocio, precioMensual: string,
 *   precioAnual: string, maxUsuarios: number | null, maxCajas?: number | null,
 *   modulos: string[] }} datos
 * @throws {AppError} 409 si ya existe un plan con esa clave (aunque esté archivado); 422 si un
 *   módulo es de otro tipo de negocio.
 */
export async function crearPlan(cuentaZendaId, datos) {
  exigirModulosDelNicho(datos.modulos, datos.tipoNegocio);
  // Si no se dice dónde va, queda de último.
  const orden = datos.orden ?? (await siguienteOrden());

  try {
    return await prisma.$transaction(async (tx) => {
      const plan = await tx.plan.create({
        data: { ...datos, modulos: ordenarModulos(datos.modulos), orden },
        select: CAMPOS_DEL_PLAN,
      });
      const presentado = presentarPlan(plan);
      await registrarEnHistorial(tx, cuentaZendaId, {
        accion: ACCIONES_CONSOLA.CREAR_PLAN,
        entidad: 'planes',
        entidadId: plan.clave,
        detalle: { plan: soloLosCampos(presentado, CAMPOS_DEL_HISTORIAL) },
      });
      return presentado;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'PLAN_YA_EXISTE', 'Ya existe un plan con esa clave');
    }
    throw error;
  }
}

/**
 * Edita un plan. Solo se guarda (y queda en el historial, con lo de antes y lo nuevo) lo que de
 * verdad cambia.
 * @param {string} cuentaZendaId Quién lo edita.
 * @param {string} clave
 * @param {CambiosDelPlan} cambios
 * @returns {Promise<{ plan: ReturnType<typeof presentarPlan>, cambiaParaLosNegocios: boolean }>}
 *   `cambiaParaLosNegocios`: cambió algo que ven los negocios que lo tienen (hay que avisarles).
 * @throws {AppError} 404 si el plan no existe; 422 si se intenta archivar el plan inicial de un
 *   tipo de negocio, si un módulo es de otro tipo de negocio o si se le ponen cajas a un plan
 *   de restaurante.
 */
export async function editarPlan(cuentaZendaId, clave, cambios) {
  if (cambios.archivado === true && PLANES_INICIALES.has(clave)) {
    throw new AppError(
      422,
      'PLAN_POR_DEFECTO',
      'Es el plan con el que empiezan los negocios nuevos: no se puede archivar',
    );
  }
  const datos = cambios.modulos
    ? { ...cambios, modulos: ordenarModulos(cambios.modulos) }
    : cambios;

  return prisma.$transaction(async (tx) => {
    // 1. El plan tiene que existir.
    const registro = await tx.plan.findUnique({ where: { clave }, select: CAMPOS_DEL_PLAN });
    if (!registro) {
      throw new AppError(404, 'PLAN_NO_EXISTE', 'No existe un plan con esa clave');
    }
    if (datos.modulos) exigirModulosDelNicho(datos.modulos, registro.tipoNegocio);
    if (typeof datos.maxCajas === 'number' && registro.tipoNegocio !== 'supermercado') {
      throw errorCajasSoloEnSupermercados();
    }
    const antes = presentarPlan(registro);

    // 2. Lo que de verdad cambia. Si nada cambia, no se guarda ni se avisa.
    const guardado = /** @type {Record<string, unknown>} */ (antes);
    const cambiados = Object.entries(datos)
      .filter(([campo, valor]) => !esIgual(guardado[campo], valor))
      .map(([campo]) => campo);
    if (cambiados.length === 0) return { plan: antes, cambiaParaLosNegocios: false };

    // 3. Guardar y dejarlo en el historial, en la misma transacción.
    const despues = presentarPlan(
      await tx.plan.update({
        where: { clave },
        data: soloLosCampos(datos, cambiados),
        select: CAMPOS_DEL_PLAN,
      }),
    );
    await registrarEnHistorial(tx, cuentaZendaId, {
      accion: ACCIONES_CONSOLA.EDITAR_PLAN,
      entidad: 'planes',
      entidadId: clave,
      detalle: {
        antes: soloLosCampos(antes, cambiados),
        despues: soloLosCampos(despues, cambiados),
      },
    });

    const loVenLosNegocios = cambiados.some((campo) =>
      CAMPOS_QUE_VEN_LOS_NEGOCIOS.some((visible) => visible === campo),
    );
    return { plan: despues, cambiaParaLosNegocios: loVenLosNegocios && despues.negocios > 0 };
  });
}

/**
 * Los negocios que tienen el plan, con su plan como quedó (los mismos datos que GET /auth/yo),
 * para avisarles en vivo después de editarlo.
 * @param {string} clave
 */
export async function negociosConElPlan(clave) {
  const registros = await prisma.tenant.findMany({
    where: { plan: clave },
    select: { id: true, ...CAMPOS_SUSCRIPCION },
  });
  return registros.map((registro) => presentarConSuscripcion(registro));
}

// ───────────────────────────── Funciones internas ─────────────────────────────

/**
 * Un plan como lo entrega la consola: módulos en el orden del catálogo y cuántos negocios lo
 * tienen.
 * @param {Prisma.PlanGetPayload<{ select: typeof CAMPOS_DEL_PLAN }>} registro
 */
function presentarPlan({ _count, modulos, ...plan }) {
  return { ...plan, modulos: ordenarModulos(modulos), negocios: _count.negocios };
}

/** El orden para que un plan nuevo quede de último. */
async function siguienteOrden() {
  const { _max } = await prisma.plan.aggregate({ _max: { orden: true } });
  return (_max.orden ?? 0) + 1;
}

/**
 * Compara un valor guardado con uno nuevo: los precios como Decimal ("120000" = 120000.00) y
 * las listas de módulos por su contenido (las dos ya vienen en el orden del catálogo).
 * @param {unknown} guardado
 * @param {unknown} nuevo
 */
function esIgual(guardado, nuevo) {
  if (guardado instanceof Prisma.Decimal) {
    return guardado.equals(aDecimal(/** @type {string} */ (nuevo)));
  }
  if (Array.isArray(guardado)) return JSON.stringify(guardado) === JSON.stringify(nuevo);
  return guardado === nuevo;
}

/**
 * Copia solo algunos campos de un objeto.
 * @param {Record<string, any>} objeto
 * @param {string[]} campos
 */
function soloLosCampos(objeto, campos) {
  return Object.fromEntries(campos.map((campo) => [campo, objeto[campo]]));
}
