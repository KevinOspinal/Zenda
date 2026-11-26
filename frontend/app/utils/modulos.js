// @ts-check
// Módulos de Zenda que se encienden o se apagan según el plan del negocio (el backend los
// define en src/config/modulos.js y entrega los activos en `modulos` de GET /auth/yo y GET
// /negocios/actual). Aquí está cómo se llama cada uno y las reglas para mostrarlos.
//
// Ocultar un módulo mejora la experiencia, pero el que bloquea es el backend (403
// MODULO_NO_INCLUIDO). Son funciones puras, para probarlas fácil (tests/unit/modulos.test.js).

/** Nombre de cada módulo, como se le dice al cliente, en el orden del backend. */
export const NOMBRES_MODULO = Object.freeze({
  domicilios: 'Domicilios',
  avisos_mesero: 'Avisos al mesero',
  inventario: 'Inventario',
  clientes: 'Clientes',
  reportes: 'Tablero del dueño',
  auditoria: 'Auditoría',
  historial_caja: 'Historial de turnos de caja',
  promociones: 'Promociones',
  reportes_excel: 'Reportes en Excel',
});

/** @typedef {keyof typeof NOMBRES_MODULO} ClaveModulo */

/** Claves de los módulos, en el orden en que se muestran. */
export const CLAVES_MODULOS = /** @type {ClaveModulo[]} */ (Object.keys(NOMBRES_MODULO));

/**
 * Los módulos que solo puede tener un restaurante (Zenda), como en el backend (`nichos` de cada
 * módulo en src/config/modulos.js): un supermercado (SuperZenda) no tiene domicilios por ahora
 * ni meseros a quienes avisar.
 */
const SOLO_RESTAURANTES = Object.freeze(['domicilios', 'avisos_mesero']);
/**
 * Y los que solo puede tener un supermercado: las promociones que la caja aplica sola y el
 * informe del periodo en Excel.
 */
const SOLO_SUPERMERCADOS = Object.freeze(['promociones', 'reportes_excel']);

/**
 * Indica si un módulo lo puede tener un tipo de negocio.
 * @param {string} clave
 * @param {string} [tipo] El tipo del negocio (sin él, restaurante).
 */
export function esModuloDelNicho(clave, tipo = 'restaurante') {
  if (tipo === 'restaurante') return !SOLO_SUPERMERCADOS.includes(clave);
  return !SOLO_RESTAURANTES.includes(clave);
}

/**
 * Las claves de los módulos que puede tener un tipo de negocio, en su orden.
 * @param {string} [tipo] El tipo del negocio (sin él, restaurante).
 * @returns {ClaveModulo[]}
 */
export function modulosDelNicho(tipo = 'restaurante') {
  return CLAVES_MODULOS.filter((clave) => esModuloDelNicho(clave, tipo));
}

/**
 * Nombre de un módulo; si no lo conoce (uno nuevo), su clave.
 * @param {string} clave
 */
export function nombreDelModulo(clave) {
  return NOMBRES_MODULO[/** @type {ClaveModulo} */ (clave)] ?? clave;
}

/**
 * Indica si el negocio tiene activo un módulo. Sin lista de módulos (un API de antes de los
 * planes), se toman todos: así nada desaparece por error, y el backend bloquea lo que no va.
 * @param {string[] | null | undefined} modulos Los `modulos` del negocio.
 * @param {string} clave
 */
export function tieneModulo(modulos, clave) {
  return !Array.isArray(modulos) || modulos.includes(clave);
}

/**
 * El plan del catálogo que trae un módulo, para decir "Esto viene en el plan …". El catálogo
 * llega ordenado del plan más sencillo al más completo: se toma el primero que lo trae.
 * Si el plan del negocio ya lo trae, Zenda se lo quitó a ese negocio: no hay otro plan que
 * ofrecerle (decirle "viene en el plan Restaurante" a quien ya está en Restaurante confunde).
 * @template {{ clave: string, modulos: string[] }} P
 * @param {P[]} planes Los planes de GET /planes.
 * @param {string} clave
 * @param {string} [planDelNegocio] Clave del plan del negocio.
 * @returns {P | null}
 */
export function planQueLoIncluye(planes, clave, planDelNegocio) {
  const suPlan = planes.find((plan) => plan.clave === planDelNegocio);
  if (suPlan?.modulos.includes(clave)) return null;
  return planes.find((plan) => plan.modulos.includes(clave)) ?? null;
}

/**
 * Deja las claves en el orden de los módulos, sin repetir. Las que no conoce van al final.
 * @param {Iterable<string>} modulos
 */
export function ordenarModulos(modulos) {
  const unicos = [...new Set(modulos)];
  const posicion = (/** @type {string} */ clave) => {
    const indice = CLAVES_MODULOS.indexOf(/** @type {ClaveModulo} */ (clave));
    return indice === -1 ? CLAVES_MODULOS.length : indice;
  };
  return unicos.sort((a, b) => posicion(a) - posicion(b));
}

/**
 * Los módulos que trae el plan del negocio, sacados de sus módulos activos y sus ajustes:
 * los activos, más los que se le quitaron, menos los que se le agregaron.
 * @param {string[]} activos
 * @param {{ modulosAgregados: string[], modulosQuitados: string[] }} ajustes
 */
export function modulosDelPlan(activos, { modulosAgregados, modulosQuitados }) {
  const agregados = new Set(modulosAgregados);
  return ordenarModulos([...activos, ...modulosQuitados].filter((m) => !agregados.has(m)));
}

/**
 * Cómo queda un módulo en el plan personalizado de un negocio, para marcar su interruptor:
 * - del_plan: viene en su plan y lo tiene.
 * - agregado: su plan no lo trae, pero a este negocio se le encendió.
 * - quitado: viene en su plan, pero a este negocio se le apagó.
 * - fuera: su plan no lo trae y no lo tiene.
 * @param {boolean} vieneEnElPlan
 * @param {boolean} encendido
 * @returns {'del_plan' | 'agregado' | 'quitado' | 'fuera'}
 */
export function estadoDelModulo(vieneEnElPlan, encendido) {
  if (vieneEnElPlan) return encendido ? 'del_plan' : 'quitado';
  return encendido ? 'agregado' : 'fuera';
}

/**
 * Qué módulos se encendieron y cuáles se apagaron entre dos listas.
 * @param {string[]} antes
 * @param {string[]} despues
 */
export function cambiosDeModulos(antes, despues) {
  return {
    encendidos: ordenarModulos(despues.filter((modulo) => !antes.includes(modulo))),
    apagados: ordenarModulos(antes.filter((modulo) => !despues.includes(modulo))),
  };
}

/**
 * Lista legible: "Inventario", "Inventario y Clientes", "Inventario, Clientes y Auditoría".
 * @param {string[]} modulos
 */
export function listaDeModulos(modulos) {
  const nombres = modulos.map(nombreDelModulo);
  if (nombres.length <= 1) return nombres.join('');
  return `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
}

/**
 * Texto del aviso cuando Zenda cambia los módulos del negocio, o '' si no cambió ninguno.
 * @param {{ encendidos: string[], apagados: string[] }} cambios
 */
export function textoDeCambiosDeModulos({ encendidos, apagados }) {
  const partes = [];
  if (encendidos.length) partes.push(`Ahora tienes ${listaDeModulos(encendidos)}.`);
  if (apagados.length) {
    const viene = apagados.length === 1 ? 'viene' : 'vienen';
    partes.push(`${listaDeModulos(apagados)} ya no ${viene} en tu plan.`);
  }
  return partes.join(' ');
}
