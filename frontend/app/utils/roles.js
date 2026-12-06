// @ts-check
// Roles: qué secciones ve cada uno, dónde empieza y qué acciones puede hacer.
//
// Es el único lugar que decide qué se muestra según el rol. Los permisos copian los del
// backend (ver la skill, contrato-api.md). Ocultar un botón mejora la experiencia, pero la
// seguridad la pone el backend: toda pantalla debe manejar el error 403 igual.
//
// Algunas secciones son de un módulo del plan (inventario, reportes...): si el negocio no lo
// tiene, salen de la navegación y, si alguien entra por un enlace, ve "Esto viene en el plan…"
// (ver moduloQueLeFalta y el layout principal).
//
// Otras son de un solo tipo de negocio (utils/nichos.js): un supermercado (SuperZenda) no tiene
// mesas, meseros ni cocina. Esas no salen en su navegación y sus páginas lo llevan al inicio.
// Algunas cambian de nombre según el tipo: el "Menú" de un restaurante es "Productos" en un
// supermercado.
import { tieneModulo } from './modulos.js';
//
// El administrador de Zenda (el equipo que vende y atiende el software) puede todo lo del
// dueño y además lo que el dueño no: los usuarios, los domiciliarios y la facturación.

/**
 * @typedef {'administrador_zenda' | 'dueno' | 'administrador' | 'supervisor' | 'cajero' | 'mesero' | 'cocina' | 'domiciliario'} Rol
 */

/** @type {Readonly<Record<Rol, { etiqueta: string, icono: string }>>} */
export const ROLES = Object.freeze({
  administrador_zenda: { etiqueta: 'Administrador Zenda', icono: 'i-lucide-shield-user' },
  dueno: { etiqueta: 'Dueño', icono: 'i-lucide-crown' },
  administrador: { etiqueta: 'Administrador', icono: 'i-lucide-briefcase' },
  // Solo SuperZenda: vende como el cajero y autoriza con su PIN lo delicado de las cajas.
  supervisor: { etiqueta: 'Supervisor', icono: 'i-lucide-user-check' },
  cajero: { etiqueta: 'Cajero', icono: 'i-lucide-calculator' },
  mesero: { etiqueta: 'Mesero', icono: 'i-lucide-hand-platter' },
  cocina: { etiqueta: 'Cocina', icono: 'i-lucide-chef-hat' },
  domiciliario: { etiqueta: 'Domiciliario', icono: 'i-lucide-bike' },
});

const TODOS = /** @type {Rol[]} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
  'mesero',
  'cocina',
  'domiciliario',
]);
/** Los que atienden a los clientes: todos menos la cocina. */
const ATIENDEN = /** @type {Rol[]} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
  'mesero',
]);
const GERENCIA = /** @type {Rol[]} */ (['administrador_zenda', 'dueno', 'administrador']);
const CAJA = /** @type {Rol[]} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
]);
/**
 * Quienes autorizan lo delicado de la caja (SuperZenda): lo hacen sin PIN en su propia caja y
 * con su PIN en la de un cajero. También anulan ventas.
 */
const AUTORIZAN = /** @type {Rol[]} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
]);
/** Los que marcan los platos como "preparando" o "listo". El mesero no: eso lo sabe la cocina. */
const PREPARAN = /** @type {Rol[]} */ ([
  'administrador_zenda',
  'dueno',
  'administrador',
  'cajero',
  'cocina',
]);
/** El dueño y, por encima de él, el administrador de Zenda. */
const DUENOS = /** @type {Rol[]} */ (['administrador_zenda', 'dueno']);
/** Solo el equipo de Zenda: las cuentas del negocio y la facturación. */
const SOLO_ZENDA = /** @type {Rol[]} */ (['administrador_zenda']);

/**
 * Acciones y los roles que el backend permite para cada una.
 * @type {Readonly<Record<string, Rol[]>>}
 */
export const PERMISOS = Object.freeze({
  tomarPedidos: ATIENDEN,
  prepararPlatos: PREPARAN, // y usar el dispositivo como pantalla de cocina
  cobrar: CAJA,
  anularPedidos: AUTORIZAN,
  // SuperZenda: anular una venta cobrada desde Últimos recibos (el cajero, con el PIN de quien
  // autoriza).
  anularVentasDelSuper: CAJA,
  devolverProductos: CAJA, // un cajero, con el PIN de quien autoriza
  autorizarEnCaja: AUTORIZAN, // quitar productos o cancelar una venta sin pedir el PIN
  manejarCaja: CAJA, // abrir, ver y cerrar el turno
  gestionarCajas: GERENCIA, // SuperZenda: crear, renombrar y desactivar las cajas
  verHistorialDeCaja: GERENCIA,
  gestionarClientes: CAJA,
  gestionarMenu: GERENCIA,
  gestionarMesas: GERENCIA,
  verInventario: CAJA,
  registrarInventario: GERENCIA, // compras y ajustes
  verKardex: GERENCIA, // el kardex lleva el costo de cada movimiento
  contarInventario: AUTORIZAN, // mermas y conteos (en SuperZenda también el supervisor)
  registrarCompras: GERENCIA, // SuperZenda: proveedores, compras y lo que se les debe
  gestionarPromociones: GERENCIA, // crearlas, cambiarlas y pausarlas
  verUsuarios: SOLO_ZENDA,
  gestionarUsuarios: SOLO_ZENDA, // crear, editar y restablecer contraseñas (también del dueño)
  gestionarDomiciliarios: SOLO_ZENDA, // registrarlos y editarlos (la caja los ve al despachar)
  darAccesoDomiciliarios: SOLO_ZENDA, // su usuario para entrar a Zenda
  liquidarDomiciliarios: CAJA, // recibir el dinero de sus domicilios contra entrega
  configurarNegocio: DUENOS, // propina, domicilio, recibo, Bre-B y puntos por compra
  configurarFacturacion: SOLO_ZENDA, // el régimen de impuestos (el dueño lo ve, no lo cambia)
  verAuditoria: DUENOS,
  verSuscripcion: DUENOS, // el plan de Zenda y sus avisos (prueba, por vencer, vencida)
  gestionarSuscripcion: SOLO_ZENDA, // registrar pagos, corregir el plan o la fecha, suspender
  verReportes: GERENCIA,
});

/** @typedef {keyof typeof PERMISOS} Accion */

/** @typedef {import('./nichos.js').TipoNegocio} TipoNegocio */

/**
 * @typedef {object} Seccion
 * @property {string} id
 * @property {string} etiqueta Texto en la navegación.
 * @property {string} icono
 * @property {string} ruta
 * @property {Rol[]} roles Quién la ve.
 * @property {import('./modulos.js').ClaveModulo} [modulo] Módulo del plan que necesita.
 * @property {TipoNegocio} [nicho] El único tipo de negocio que la tiene (sin él, los dos).
 * @property {Partial<Record<TipoNegocio, { etiqueta: string, icono: string }>>} [porNicho]
 *   Cómo se llama y qué ícono lleva en un tipo de negocio, si cambia.
 * @property {boolean} [oculta] No aparece en la navegación: se entra por otro camino.
 */

/**
 * Secciones de la app en el orden en que aparecen en la navegación.
 * @type {ReadonlyArray<Seccion>}
 */
export const SECCIONES = Object.freeze([
  {
    id: 'reportes',
    etiqueta: 'Reportes',
    icono: 'i-lucide-chart-column',
    ruta: '/reportes',
    roles: GERENCIA,
    modulo: 'reportes',
  },
  {
    id: 'caja',
    etiqueta: 'Caja',
    icono: 'i-lucide-calculator',
    ruta: '/caja',
    roles: CAJA,
  },
  {
    id: 'mesas',
    etiqueta: 'Mesas',
    icono: 'i-lucide-layout-grid',
    ruta: '/mesas',
    roles: ATIENDEN,
    nicho: 'restaurante',
  },
  {
    id: 'pedidos',
    etiqueta: 'Pedidos',
    icono: 'i-lucide-notebook-pen',
    ruta: '/pedidos',
    roles: ['mesero'],
    nicho: 'restaurante',
  },
  {
    id: 'avisos',
    etiqueta: 'Avisos',
    icono: 'i-lucide-bell',
    ruta: '/avisos',
    roles: ['mesero'],
    modulo: 'avisos_mesero',
    nicho: 'restaurante',
  },
  {
    id: 'mostrador',
    etiqueta: 'Mostrador',
    icono: 'i-lucide-shopping-bag',
    // Ruta propia (no /caja/mostrador) para que la navegación no marque Caja también.
    ruta: '/mostrador',
    roles: CAJA,
    // En un supermercado es donde se vende todo el día.
    porNicho: { supermercado: { etiqueta: 'Vender', icono: 'i-lucide-scan-barcode' } },
  },
  {
    id: 'clientes',
    etiqueta: 'Clientes',
    icono: 'i-lucide-contact',
    ruta: '/clientes',
    roles: CAJA,
    modulo: 'clientes',
  },
  {
    id: 'puntos',
    etiqueta: 'Puntos',
    icono: 'i-lucide-star',
    ruta: '/puntos',
    // Los ven el supervisor y la gerencia; se ganan y se usan en la caja.
    roles: AUTORIZAN,
    modulo: 'clientes',
    nicho: 'supermercado',
  },
  {
    id: 'promociones',
    etiqueta: 'Promociones',
    icono: 'i-lucide-tag',
    ruta: '/promociones',
    // El supervisor (SuperZenda) las ve para explicarle al cliente; la gerencia las crea y las
    // cambia. En un restaurante se aplican solas a la cuenta de cada pedido.
    roles: AUTORIZAN,
    modulo: 'promociones',
  },
  {
    id: 'etiquetas',
    etiqueta: 'Etiquetas',
    icono: 'i-lucide-tags',
    ruta: '/etiquetas',
    // Etiquetas de góndola con el precio y la promoción: las imprimen el supervisor y la
    // gerencia. Vienen con el módulo de promociones (planes Super y Super Pro).
    roles: AUTORIZAN,
    modulo: 'promociones',
    nicho: 'supermercado',
  },
  {
    id: 'menu',
    etiqueta: 'Menú',
    icono: 'i-lucide-book-open-text',
    ruta: '/admin/menu',
    roles: GERENCIA,
    porNicho: { supermercado: { etiqueta: 'Productos', icono: 'i-lucide-shopping-basket' } },
  },
  {
    id: 'mesasAdmin',
    etiqueta: 'Mesas y zonas',
    icono: 'i-lucide-armchair',
    ruta: '/admin/mesas',
    roles: GERENCIA,
    nicho: 'restaurante',
  },
  {
    id: 'compras',
    etiqueta: 'Compras',
    icono: 'i-lucide-truck',
    ruta: '/compras',
    roles: GERENCIA,
    modulo: 'inventario',
    nicho: 'supermercado',
  },
  {
    id: 'inventario',
    etiqueta: 'Inventario',
    icono: 'i-lucide-package',
    ruta: '/admin/inventario',
    // El supervisor solo existe en SuperZenda: registra mermas y hace los conteos.
    roles: AUTORIZAN,
    modulo: 'inventario',
  },
  {
    id: 'usuarios',
    etiqueta: 'Usuarios',
    icono: 'i-lucide-users',
    ruta: '/admin/usuarios',
    roles: SOLO_ZENDA,
  },
  {
    id: 'domiciliarios',
    etiqueta: 'Domiciliarios',
    icono: 'i-lucide-bike',
    ruta: '/admin/domiciliarios',
    roles: SOLO_ZENDA,
    modulo: 'domicilios',
  },
  {
    id: 'turnos',
    etiqueta: 'Turnos',
    icono: 'i-lucide-history',
    ruta: '/admin/turnos',
    roles: GERENCIA,
    modulo: 'historial_caja',
  },
  {
    id: 'configuracion',
    etiqueta: 'Configuración',
    icono: 'i-lucide-settings',
    ruta: '/admin/configuracion',
    roles: DUENOS,
  },
  {
    id: 'auditoria',
    etiqueta: 'Auditoría',
    icono: 'i-lucide-shield-check',
    ruta: '/admin/auditoria',
    roles: DUENOS,
    modulo: 'auditoria',
  },
  {
    id: 'cocina',
    etiqueta: 'Cocina',
    icono: 'i-lucide-chef-hat',
    ruta: '/cocina',
    roles: PREPARAN,
    nicho: 'restaurante',
    // Se abre con "Usar como pantalla de cocina" (menú del usuario y perfil).
    oculta: true,
  },
  {
    id: 'entregas',
    etiqueta: 'Entregas',
    icono: 'i-lucide-bike',
    ruta: '/entregas',
    roles: ['domiciliario'],
  },
  {
    id: 'perfil',
    etiqueta: 'Perfil',
    icono: 'i-lucide-circle-user',
    ruta: '/perfil',
    roles: TODOS,
  },
]);

/** Las únicas pantallas de la cuenta de la cocina. */
const RUTAS_DE_LA_COCINA = Object.freeze(['/cocina', '/perfil']);
/** Las únicas pantallas del domiciliario. */
const RUTAS_DEL_DOMICILIARIO = Object.freeze(['/entregas', '/perfil']);

/** Pantalla con la que empieza cada rol al ingresar. */
export const INICIO_POR_ROL = Object.freeze({
  administrador_zenda: '/reportes',
  dueno: '/reportes',
  administrador: '/reportes',
  supervisor: '/caja',
  cajero: '/caja',
  mesero: '/mesas',
  cocina: '/cocina',
  domiciliario: '/entregas',
});

/**
 * Indica si un rol puede hacer una acción.
 * @param {Rol | null | undefined} rol
 * @param {Accion} accion
 */
export function puede(rol, accion) {
  return Boolean(rol) && PERMISOS[accion].includes(/** @type {Rol} */ (rol));
}

/**
 * Indica si una sección existe en un tipo de negocio.
 * @param {Seccion} seccion
 * @param {string} [tipo] El tipo del negocio (sin él, restaurante).
 */
export function esSeccionDelNicho(seccion, tipo = 'restaurante') {
  return !seccion.nicho || seccion.nicho === tipo;
}

/**
 * La sección con el nombre y el ícono que lleva en un tipo de negocio.
 * @param {Seccion} seccion
 * @param {string} [tipo] El tipo del negocio (sin él, restaurante).
 * @returns {Seccion}
 */
export function seccionDelNicho(seccion, tipo = 'restaurante') {
  const propia = seccion.porNicho?.[/** @type {TipoNegocio} */ (tipo)];
  return propia ? { ...seccion, ...propia } : seccion;
}

/**
 * Secciones que ve un rol en la navegación, en orden: las de su rol y su tipo de negocio cuyo
 * módulo trae el plan, con el nombre que llevan en ese tipo.
 * @param {Rol} rol
 * @param {string[]} [modulos] Los módulos activos del negocio (sin ellos, todos).
 * @param {string} [tipo] El tipo del negocio (sin él, restaurante).
 * @returns {Seccion[]}
 */
export function seccionesDe(rol, modulos, tipo = 'restaurante') {
  return SECCIONES.filter(
    (seccion) =>
      seccion.roles.includes(rol) &&
      !seccion.oculta &&
      esSeccionDelNicho(seccion, tipo) &&
      (!seccion.modulo || tieneModulo(modulos, seccion.modulo)),
  ).map((seccion) => seccionDelNicho(seccion, tipo));
}

/**
 * Ruta de inicio de un rol. La gerencia empieza en los reportes; si su plan no trae el tablero
 * del dueño, en la caja.
 * @param {Rol} rol
 * @param {string[]} [modulos] Los módulos activos del negocio (sin ellos, todos).
 */
export function inicioDe(rol, modulos) {
  const inicio = INICIO_POR_ROL[rol];
  if (inicio === '/reportes' && !tieneModulo(modulos, 'reportes')) return '/caja';
  return inicio;
}

/**
 * El módulo que necesita una sección y el negocio no tiene, o null si puede usarla.
 * @param {string | undefined} seccion Id de la sección (el `seccion` de la página).
 * @param {string[]} [modulos] Los módulos activos del negocio (sin ellos, todos).
 * @returns {import('./modulos.js').ClaveModulo | null}
 */
export function moduloQueLeFalta(seccion, modulos) {
  const modulo = SECCIONES.find((s) => s.id === seccion)?.modulo;
  return modulo && !tieneModulo(modulos, modulo) ? modulo : null;
}

/**
 * Decide si el usuario puede entrar a una página o a dónde hay que llevarlo.
 * La usa el middleware de sesión en cada navegación.
 * @param {object} datos
 * @param {string} datos.ruta Ruta a la que quiere ir, por ejemplo "/caja".
 * @param {boolean} [datos.publica] La página se ve sin sesión (ingreso y registro).
 * @param {string} [datos.seccion] Sección a la que pertenece la página (id de SECCIONES).
 * @param {Rol | null} datos.rol Rol de la sesión activa, o null si no hay sesión.
 * @param {string[]} [datos.modulos] Módulos activos del negocio: deciden el inicio. Una página
 *   de un módulo que no tiene no redirige: muestra "Esto viene en el plan…" (layout principal).
 * @param {string} [datos.tipo] Tipo del negocio: una página de una sección de otro tipo (las
 *   mesas en un supermercado) lleva al inicio.
 * @returns {string | null} Ruta a la que hay que redirigir, o null si puede entrar.
 */
export function redireccionNecesaria({ ruta, publica = false, seccion, rol, modulos, tipo }) {
  // 1. Sin sesión: solo las páginas públicas.
  if (!rol) return publica ? null : '/ingresar';

  // 2. Con sesión, el ingreso, el registro y la raíz llevan al inicio del rol.
  if (publica || ruta === '/') return inicioDe(rol, modulos);

  // 3. Una página de una sección solo la ven los roles de esa sección, en su tipo de negocio.
  const datosSeccion = SECCIONES.find((s) => s.id === seccion);
  if (
    datosSeccion &&
    (!datosSeccion.roles.includes(rol) || !esSeccionDelNicho(datosSeccion, tipo))
  ) {
    return inicioDe(rol, modulos);
  }

  // 4. La cuenta de la cocina solo ve su tablero y su perfil (por ejemplo, no abre un pedido),
  //    y el domiciliario, sus entregas y su perfil.
  if (rol === 'cocina' && !RUTAS_DE_LA_COCINA.includes(ruta)) return inicioDe(rol, modulos);
  if (rol === 'domiciliario' && !RUTAS_DEL_DOMICILIARIO.includes(ruta)) {
    return inicioDe(rol, modulos);
  }

  return null;
}
