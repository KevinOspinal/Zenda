// @ts-check
// Importar y exportar el catálogo en Excel (SuperZenda): cargar miles de productos de una vez
// o cambiar muchos datos editando el Excel que se descargó.
//
// Importar se hace en dos pasos con el mismo archivo:
// 1. revisar: dice cuántos productos se crean, cuántos se actualizan y qué filas tienen errores,
//    sin guardar nada.
// 2. aplicar: guarda los cambios. Las filas con errores se saltan; se corrigen y se vuelve a
//    subir el archivo (subirlo dos veces no duplica nada).
//
// Cómo se reconoce un producto que ya existe: por uno de sus códigos de barras, si no por su
// PLU y si no por su nombre exacto (sin importar tildes ni mayúsculas). Si no se reconoce, es
// nuevo. En un producto que ya existe, una celda vacía deja el dato como estaba, los códigos de
// barras del archivo se agregan (no se quitan los que ya tenía) y las existencias no se tocan:
// se cambian desde Inventario, para que cuadren con sus movimientos.
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { IMPUESTO_POR_REGIMEN } from '../../config/impuestos.js';
import { ACCIONES, registrarAuditoria } from '../../lib/auditoria.js';
import { aDecimal } from '../../lib/dinero.js';
import { esquemaMonto, textoObligatorio } from '../../lib/esquemas.js';
import { conNegocio } from '../../lib/negocio.js';
import { sinTildes } from '../../lib/texto.js';
import { COLUMNAS, escribirExcelDeProductos, leerExcelDeProductos } from './excelDeProductos.js';
import {
  UNIDADES_VENTA,
  esquemaCantidad,
  esquemaListaCodigos,
  esquemaPlu,
} from './menu.schemas.js';

/** @typedef {import('../../lib/tokens.js').DatosSesion} DatosSesion */
/** @typedef {import('../../lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('./menu.schemas.js').UnidadVenta} UnidadVenta */
/** @typedef {import('./excelDeProductos.js').FilaDelExcel} FilaDelExcel */
/** @typedef {import('./excelDeProductos.js').ClaveColumna} ClaveColumna */

/** Cuántos errores y cuántos cambios se devuelven en el resumen. */
const MAXIMO_EN_EL_RESUMEN = 200;

/** Cuántos registros se crean en cada INSERT. */
const REGISTROS_POR_LOTE = 1000;

// ───────────────────────────── Lectura de cada fila ─────────────────────────────

/** Unidad de venta de cada forma común de escribirla (sin tildes ni mayúsculas). */
const UNIDAD_POR_NOMBRE = Object.freeze(
  /** @type {Record<string, UnidadVenta>} */ ({
    unidad: 'unidad',
    unidades: 'unidad',
    und: 'unidad',
    un: 'unidad',
    u: 'unidad',
    kilogramo: 'kilogramo',
    kilogramos: 'kilogramo',
    kilo: 'kilogramo',
    kilos: 'kilogramo',
    kg: 'kilogramo',
    gramo: 'gramo',
    gramos: 'gramo',
    gr: 'gramo',
    g: 'gramo',
    libra: 'libra',
    libras: 'libra',
    lb: 'libra',
    litro: 'litro',
    litros: 'litro',
    lt: 'litro',
    l: 'litro',
  }),
);

const SI = new Set(['si', 's', 'x', '1', 'true', 'verdadero']);
const NO = new Set(['no', 'n', '0', 'false', 'falso']);

/**
 * Pesos como se escriben en Colombia ("$ 5.600", "5.600,50") en el formato del API ("5600",
 * "5600.50"). Lo que no se reconoce se deja igual para que la validación diga qué está mal.
 * @param {string} texto
 */
export function normalizarPesos(texto) {
  const limpio = texto.replace(/[$\s]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(limpio)) {
    return limpio.replace(/\./g, '').replace(',', '.');
  }
  if (/^\d+,\d{1,2}$/.test(limpio)) return limpio.replace(',', '.');
  // Un número de Excel con decimales de más (5600.000000001) se deja en centavos.
  if (/^\d+\.\d{3,}$/.test(limpio)) return aDecimal(limpio).toDecimalPlaces(2).toString();
  return limpio;
}

/**
 * Cantidad escrita con coma decimal ("1,5") en el formato del API ("1.5").
 * @param {string} texto
 */
function normalizarCantidad(texto) {
  const limpio = texto.replace(/\s/g, '');
  return /^\d+,\d+$/.test(limpio) ? limpio.replace(',', '.') : limpio;
}

/** Sí o no: acepta "Sí", "si", "x", "1", "No", "0"... */
const esquemaSiNo = z
  .string()
  .transform((texto) => sinTildes(texto.trim()))
  .refine((texto) => SI.has(texto) || NO.has(texto), 'escriba Sí o No')
  .transform((texto) => SI.has(texto));

/** Una celda que puede venir vacía (null) o con un valor que pasa por `esquema`. */
const opcional = (/** @type {z.ZodType} */ esquema) => esquema.nullable().optional();

/** Esquema de una fila, con sus valores ya como texto. */
const esquemaFila = z.object({
  codigos: opcional(
    z
      .string()
      .transform((texto) => texto.split(/[,;\s]+/).filter(Boolean))
      .pipe(esquemaListaCodigos),
  ),
  plu: opcional(esquemaPlu),
  nombre: opcional(textoObligatorio(80)),
  categoria: opcional(textoObligatorio(60)),
  marca: opcional(z.string().trim().max(60, 'máximo 60 caracteres')),
  unidad: opcional(
    z
      .string()
      .transform((texto) => UNIDAD_POR_NOMBRE[sinTildes(texto.trim()).replace(/\.$/, '')])
      .pipe(z.enum(UNIDADES_VENTA, 'escriba Unidad, Kilogramo, Gramo, Libra o Litro')),
  ),
  costo: opcional(z.string().transform(normalizarPesos).pipe(esquemaMonto)),
  precio: opcional(
    z
      .string()
      .transform(normalizarPesos)
      .pipe(esquemaMonto)
      .refine((valor) => aDecimal(valor).greaterThan(0), 'debe ser mayor que cero'),
  ),
  controlaStock: opcional(esquemaSiNo),
  stock: opcional(z.string().transform(normalizarCantidad).pipe(esquemaCantidad)),
  stockMinimo: opcional(z.string().transform(normalizarCantidad).pipe(esquemaCantidad)),
  activo: opcional(esquemaSiNo),
});

/**
 * @typedef {object} DatosDeFila Lo que trae una fila válida. null o undefined: celda vacía.
 * @property {string[] | null} [codigos]
 * @property {string | null} [plu]
 * @property {string | null} [nombre]
 * @property {string | null} [categoria]
 * @property {string | null} [marca]
 * @property {UnidadVenta | null} [unidad]
 * @property {string | null} [costo]
 * @property {string | null} [precio]
 * @property {boolean | null} [controlaStock]
 * @property {string | null} [stock]
 * @property {string | null} [stockMinimo]
 * @property {boolean | null} [activo]
 */

/** Título de cada columna, para los mensajes de error. */
const TITULO_DE_COLUMNA = new Map(COLUMNAS.map((columna) => [columna.clave, columna.titulo]));

/**
 * Valida una fila del Excel.
 * @param {FilaDelExcel} fila
 * @returns {{ datos: DatosDeFila } | { error: string }}
 */
export function leerFila(fila) {
  const resultado = esquemaFila.safeParse(fila.valores);
  if (resultado.success) return { datos: /** @type {DatosDeFila} */ (resultado.data) };
  const error = resultado.error.issues
    .map(
      (issue) => `${TITULO_DE_COLUMNA.get(/** @type {any} */ (issue.path[0]))}: ${issue.message}`,
    )
    .join('; ');
  return { error };
}

// ───────────────────────────── Plan de la importación ─────────────────────────────

/**
 * @typedef {object} ProductoExistente
 * @property {string} id
 * @property {string} nombre
 * @property {string} categoriaId
 * @property {string | null} plu
 * @property {string | null} marca
 * @property {UnidadVenta} unidad
 * @property {import('../../lib/dinero.js').ValorNumerico | null} costo
 * @property {import('../../lib/dinero.js').ValorNumerico} precio
 * @property {boolean} controlaStock
 * @property {import('../../lib/dinero.js').ValorNumerico | null} stockMinimo
 * @property {boolean} activo
 * @property {string[]} codigos
 */

/**
 * @typedef {object} ProductoNuevo
 * @property {number} fila
 * @property {string} nombre
 * @property {string} categoria Nombre de la categoría (existente o nueva).
 * @property {string[]} codigos
 * @property {string | null} plu
 * @property {string | null} marca
 * @property {UnidadVenta} unidad
 * @property {string | null} costo
 * @property {string} precio
 * @property {boolean} controlaStock
 * @property {string | null} stock Existencias iniciales.
 * @property {string | null} stockMinimo
 * @property {boolean} activo
 */

/**
 * @typedef {object} ProductoActualizado
 * @property {number} fila
 * @property {string} productoId
 * @property {string} nombre Nombre que tenía.
 * @property {Record<string, unknown>} cambios Solo los campos que cambian. `categoria` es el
 *   nombre de la categoría (existente o nueva).
 * @property {string[]} codigosNuevos Códigos que se le agregan.
 * @property {string | null} precioAnterior Si cambia el precio, el que tenía.
 */

/**
 * @typedef {object} PlanDeImportacion
 * @property {number} filas Filas con datos.
 * @property {ProductoNuevo[]} nuevos
 * @property {ProductoActualizado[]} actualizados
 * @property {number} sinCambios
 * @property {{ fila: number, mensaje: string }[]} errores
 * @property {string[]} categoriasNuevas
 * @property {number} existenciasIgnoradas Filas de productos que ya existían con existencias
 *   escritas (no se cambian desde aquí).
 */

/**
 * Nombre comparable: sin tildes, sin mayúsculas y con un solo espacio.
 * @param {string} nombre
 */
function nombreComparable(nombre) {
  return sinTildes(nombre).replace(/\s+/g, ' ').trim();
}

/**
 * Decide qué hacer con cada fila: crear un producto, actualizar uno que existe, dejarlo igual
 * o reportar un error. No toca la base: es una función pura, fácil de probar.
 * @param {FilaDelExcel[]} filas
 * @param {ProductoExistente[]} existentes Todos los productos del negocio.
 * @param {{ id: string, nombre: string }[]} categorias Todas las categorías del negocio.
 * @returns {PlanDeImportacion}
 */
export function planearImportacion(filas, existentes, categorias) {
  // 1. Índices de lo que ya existe.
  /** @type {Map<string, ProductoExistente>} */
  const porCodigo = new Map();
  /** @type {Map<string, ProductoExistente>} */
  const porPlu = new Map();
  /** @type {Map<string, ProductoExistente | null>} null: hay dos con ese nombre. */
  const porNombre = new Map();
  for (const producto of existentes) {
    for (const codigo of producto.codigos) porCodigo.set(codigo, producto);
    if (producto.plu) porPlu.set(producto.plu, producto);
    const nombre = nombreComparable(producto.nombre);
    porNombre.set(nombre, porNombre.has(nombre) ? null : producto);
  }
  const categoriaPorNombre = new Map(
    categorias.map((categoria) => [nombreComparable(categoria.nombre), categoria]),
  );
  const nombreDeCategoria = new Map(
    categorias.map((categoria) => [categoria.id, categoria.nombre]),
  );

  /** @type {PlanDeImportacion} */
  const plan = {
    filas: filas.length,
    nuevos: [],
    actualizados: [],
    sinCambios: 0,
    errores: [],
    categoriasNuevas: [],
    existenciasIgnoradas: 0,
  };
  // Lo que ya apareció en filas anteriores, para no repetir códigos, PLU ni productos.
  /** @type {Map<string, number>} */
  const codigoEnFila = new Map();
  /** @type {Map<string, number>} */
  const pluEnFila = new Map();
  /** @type {Map<string, number>} id o nombre del producto → fila */
  const productoEnFila = new Map();
  /** @type {Map<string, string>} nombre comparable → como se escribió la primera vez */
  const categoriasNuevas = new Map();

  for (const fila of filas) {
    /** @param {string} mensaje */
    const error = (mensaje) => plan.errores.push({ fila: fila.numero, mensaje });

    // 2. Validar los valores de la fila.
    const leida = leerFila(fila);
    if ('error' in leida) {
      error(leida.error);
      continue;
    }
    const datos = leida.datos;
    const codigos = datos.codigos ?? [];

    // 3. ¿Qué producto es? Por código, luego por PLU, luego por nombre.
    const porSusCodigos = new Set(
      codigos.map((codigo) => porCodigo.get(codigo)).filter((producto) => producto !== undefined),
    );
    if (porSusCodigos.size > 1) {
      const nombres = [...porSusCodigos].map((producto) => `"${producto.nombre}"`).join(' y ');
      error(`Sus códigos de barras son de productos distintos: ${nombres}`);
      continue;
    }
    const porCodigoOPlu = [...porSusCodigos][0] ?? (datos.plu ? porPlu.get(datos.plu) : undefined);
    const nombre = datos.nombre ? nombreComparable(datos.nombre) : undefined;
    if (!porCodigoOPlu && nombre && porNombre.get(nombre) === null) {
      error(`Hay dos productos llamados "${datos.nombre}": escribe su código de barras o su PLU`);
      continue;
    }
    const existente = porCodigoOPlu ?? (nombre ? (porNombre.get(nombre) ?? undefined) : undefined);

    // 4. Su PLU no puede ser de otro producto.
    const delPlu = datos.plu ? porPlu.get(datos.plu) : undefined;
    if (delPlu && delPlu !== existente) {
      error(`El PLU ${datos.plu} ya es de "${delPlu.nombre}"`);
      continue;
    }

    // 5. Ni sus códigos, ni su PLU, ni el producto pueden repetirse en el archivo.
    const codigoRepetido = codigos.find((codigo) => codigoEnFila.has(codigo));
    if (codigoRepetido) {
      error(`El código ${codigoRepetido} ya está en la fila ${codigoEnFila.get(codigoRepetido)}`);
      continue;
    }
    if (datos.plu && pluEnFila.has(datos.plu)) {
      error(`El PLU ${datos.plu} ya está en la fila ${pluEnFila.get(datos.plu)}`);
      continue;
    }
    // Un producto nuevo con código se distingue por su código (sus códigos ya se revisaron);
    // uno sin código, por su nombre.
    const claveProducto =
      existente?.id ?? (codigos.length > 0 ? `codigo:${codigos[0]}` : `nombre:${nombre ?? ''}`);
    if ((existente || nombre) && productoEnFila.has(claveProducto)) {
      error(`Este producto ya está en la fila ${productoEnFila.get(claveProducto)}`);
      continue;
    }

    // 6. Un producto nuevo necesita nombre, categoría y precio.
    if (!existente) {
      const faltan = [
        !datos.nombre && 'el nombre',
        !datos.categoria && 'la categoría',
        !datos.precio && 'el precio',
      ].filter(Boolean);
      if (faltan.length > 0) {
        error(`Para crear el producto falta ${faltan.join(', ')}`);
        continue;
      }
    }

    // 7. La fila es válida: marcar lo que ocupa.
    for (const codigo of codigos) codigoEnFila.set(codigo, fila.numero);
    if (datos.plu) pluEnFila.set(datos.plu, fila.numero);
    productoEnFila.set(claveProducto, fila.numero);

    // 8. Su categoría: una que existe o una nueva.
    /** @type {string | undefined} */
    let categoria;
    if (datos.categoria) {
      const comparable = nombreComparable(datos.categoria);
      const delNegocio = categoriaPorNombre.get(comparable);
      if (delNegocio) {
        categoria = delNegocio.nombre;
      } else {
        if (!categoriasNuevas.has(comparable)) categoriasNuevas.set(comparable, datos.categoria);
        categoria = categoriasNuevas.get(comparable);
      }
    }

    // 9. Crear o actualizar.
    if (!existente) {
      plan.nuevos.push({
        fila: fila.numero,
        nombre: /** @type {string} */ (datos.nombre),
        categoria: /** @type {string} */ (categoria),
        codigos,
        plu: datos.plu ?? null,
        marca: datos.marca ?? null,
        unidad: datos.unidad ?? 'unidad',
        costo: datos.costo ?? null,
        precio: /** @type {string} */ (datos.precio),
        // En un supermercado casi todo controla inventario.
        controlaStock: datos.controlaStock ?? true,
        stock: datos.stock ?? null,
        stockMinimo: datos.stockMinimo ?? null,
        activo: datos.activo ?? true,
      });
      continue;
    }

    if (datos.stock !== null && datos.stock !== undefined) plan.existenciasIgnoradas += 1;
    const cambios = cambiosDelProducto(existente, datos, categoria, nombreDeCategoria);
    const codigosNuevos = codigos.filter((codigo) => !existente.codigos.includes(codigo));
    if (Object.keys(cambios).length === 0 && codigosNuevos.length === 0) {
      plan.sinCambios += 1;
      continue;
    }
    plan.actualizados.push({
      fila: fila.numero,
      productoId: existente.id,
      nombre: existente.nombre,
      cambios,
      codigosNuevos,
      precioAnterior: 'precio' in cambios ? aDecimal(existente.precio).toFixed(2) : null,
    });
  }

  plan.categoriasNuevas = [...categoriasNuevas.values()];
  return plan;
}

/**
 * Los campos de un producto que la fila cambia. Una celda vacía no cambia nada.
 * @param {ProductoExistente} existente
 * @param {DatosDeFila} datos
 * @param {string | undefined} categoria Nombre de la categoría de la fila.
 * @param {Map<string, string>} nombreDeCategoria
 */
function cambiosDelProducto(existente, datos, categoria, nombreDeCategoria) {
  /** @type {Record<string, unknown>} */
  const cambios = {};
  /** @param {unknown} valor */
  const escrito = (valor) => valor !== null && valor !== undefined;
  /**
   * @param {import('../../lib/dinero.js').ValorNumerico | null} actual
   * @param {string} nuevo
   */
  const numeroDistinto = (actual, nuevo) => actual === null || !aDecimal(actual).equals(nuevo);

  if (escrito(datos.nombre) && datos.nombre !== existente.nombre) cambios.nombre = datos.nombre;
  if (categoria && categoria !== nombreDeCategoria.get(existente.categoriaId)) {
    cambios.categoria = categoria;
  }
  if (escrito(datos.plu) && datos.plu !== existente.plu) cambios.plu = datos.plu;
  if (escrito(datos.marca) && datos.marca !== existente.marca) cambios.marca = datos.marca;
  if (escrito(datos.unidad) && datos.unidad !== existente.unidad) cambios.unidad = datos.unidad;
  if (
    escrito(datos.costo) &&
    numeroDistinto(existente.costo, /** @type {string} */ (datos.costo))
  ) {
    cambios.costo = datos.costo;
  }
  if (
    escrito(datos.precio) &&
    numeroDistinto(existente.precio, /** @type {string} */ (datos.precio))
  ) {
    cambios.precio = datos.precio;
  }
  if (escrito(datos.controlaStock) && datos.controlaStock !== existente.controlaStock) {
    cambios.controlaStock = datos.controlaStock;
  }
  if (
    escrito(datos.stockMinimo) &&
    numeroDistinto(existente.stockMinimo, /** @type {string} */ (datos.stockMinimo))
  ) {
    cambios.stockMinimo = datos.stockMinimo;
  }
  if (escrito(datos.activo) && datos.activo !== existente.activo) cambios.activo = datos.activo;
  return cambios;
}

// ───────────────────────────── Importar ─────────────────────────────

/**
 * Importa un Excel de productos: lo revisa o lo aplica.
 * @param {DatosSesion} sesion
 * @param {Buffer} archivo
 * @param {'revisar' | 'aplicar'} modo
 */
export async function importarProductos(sesion, archivo, modo) {
  // 1. Leer el archivo antes de abrir la transacción (es trabajo de CPU, no de la base).
  const { filas, ignoradas } = await leerExcelDeProductos(archivo);

  return conNegocio(
    sesion.tenantId,
    async (tx) => {
      // 2. Planear contra lo que ya existe en el negocio.
      const [existentes, categorias] = await Promise.all([
        productosExistentes(tx),
        tx.categoria.findMany({ select: { id: true, nombre: true, orden: true } }),
      ]);
      const plan = planearImportacion(filas, existentes, categorias);

      // 3. Aplicar, si se pidió.
      if (modo === 'aplicar') await aplicarPlan(tx, sesion, plan, categorias);

      return resumenDelPlan(plan, modo, ignoradas);
    },
    // Un catálogo de miles de productos toma más que los 5 s normales.
    { timeout: 120_000 },
  );
}

/**
 * Todos los productos del negocio con sus códigos, como los necesita el plan.
 * @param {TransaccionPrisma} tx
 * @returns {Promise<ProductoExistente[]>}
 */
async function productosExistentes(tx) {
  const productos = await tx.producto.findMany({
    select: {
      id: true,
      nombre: true,
      categoriaId: true,
      plu: true,
      marca: true,
      unidad: true,
      costo: true,
      precio: true,
      controlaStock: true,
      stockMinimo: true,
      activo: true,
      codigos: { select: { codigo: true } },
    },
  });
  return productos.map((producto) => ({
    ...producto,
    codigos: producto.codigos.map((codigo) => codigo.codigo),
  }));
}

/**
 * Guarda el plan: categorías nuevas, productos nuevos con sus códigos y existencias iniciales,
 * y los cambios de los que ya existían. Todo queda en un registro de la auditoría.
 * @param {TransaccionPrisma} tx
 * @param {DatosSesion} sesion
 * @param {PlanDeImportacion} plan
 * @param {{ id: string, nombre: string, orden: number }[]} categorias
 */
async function aplicarPlan(tx, sesion, plan, categorias) {
  const { tenantId } = sesion;

  // 1. Las categorías nuevas van al final del menú.
  const idDeCategoria = new Map(categorias.map((categoria) => [categoria.nombre, categoria.id]));
  let orden = Math.max(-1, ...categorias.map((categoria) => categoria.orden));
  for (const nombre of plan.categoriasNuevas) {
    orden += 1;
    const creada = await tx.categoria.create({ data: { tenantId, nombre, orden } });
    idDeCategoria.set(nombre, creada.id);
  }

  // 2. Los productos nuevos. Su impuesto es el del régimen del negocio, como en el formulario.
  const negocio = await tx.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { regimenImpuesto: true },
  });
  const tipoImpuesto = IMPUESTO_POR_REGIMEN[negocio.regimenImpuesto] ?? 'exento';
  const nuevos = plan.nuevos.map((producto) => ({ ...producto, id: randomUUID() }));
  const conExistencias = nuevos.filter(
    (producto) =>
      producto.controlaStock && producto.stock && aDecimal(producto.stock).greaterThan(0),
  );
  await crearEnLotes(
    nuevos.map((producto) => ({
      id: producto.id,
      tenantId,
      categoriaId: /** @type {string} */ (idDeCategoria.get(producto.categoria)),
      nombre: producto.nombre,
      precio: producto.precio,
      tipoImpuesto,
      controlaStock: producto.controlaStock,
      stock: conExistencias.includes(producto) ? /** @type {string} */ (producto.stock) : '0',
      activo: producto.activo,
      plu: producto.plu,
      unidad: producto.unidad,
      marca: producto.marca,
      costo: producto.costo,
      stockMinimo: producto.stockMinimo,
    })),
    (lote) => tx.producto.createMany({ data: lote }),
  );
  // Las existencias iniciales se registran como una compra, para que el inventario cuadre
  // con la suma de sus movimientos (igual que en prisma/seed.js).
  await crearEnLotes(
    conExistencias.map((producto) => ({
      tenantId,
      productoId: producto.id,
      tipo: /** @type {const} */ ('compra'),
      cantidad: /** @type {string} */ (producto.stock),
      // El kardex empieza con estas existencias, al costo que trae el archivo.
      saldo: /** @type {string} */ (producto.stock),
      costoUnitario: producto.costo,
      usuarioId: sesion.usuarioId,
      motivo: 'Existencias iniciales (importación)',
    })),
    (lote) => tx.movimientoInventario.createMany({ data: lote }),
  );

  // 3. Los cambios de los productos que ya existían.
  for (const { productoId, cambios } of plan.actualizados) {
    if (Object.keys(cambios).length === 0) continue;
    const { categoria, ...resto } = cambios;
    await tx.producto.update({
      where: { id: productoId },
      data: {
        ...resto,
        ...(categoria ? { categoriaId: idDeCategoria.get(/** @type {string} */ (categoria)) } : {}),
      },
    });
  }

  // 4. Los códigos de barras de los nuevos y los que se agregan a los que ya existían.
  await crearEnLotes(
    [
      ...nuevos.flatMap((producto) =>
        producto.codigos.map((codigo) => ({ tenantId, productoId: producto.id, codigo })),
      ),
      ...plan.actualizados.flatMap((producto) =>
        producto.codigosNuevos.map((codigo) => ({
          tenantId,
          productoId: producto.productoId,
          codigo,
        })),
      ),
    ],
    (lote) => tx.codigoBarras.createMany({ data: lote }),
  );

  // 5. La auditoría: cuántos se crearon y se actualizaron, y cada precio que cambió.
  await registrarAuditoria(tx, sesion, {
    accion: ACCIONES.IMPORTAR_PRODUCTOS,
    entidad: 'productos',
    detalle: {
      nuevos: plan.nuevos.length,
      actualizados: plan.actualizados.length,
      categoriasNuevas: plan.categoriasNuevas,
      preciosCambiados: plan.actualizados
        .filter((producto) => producto.precioAnterior !== null)
        .map((producto) => ({
          producto: producto.nombre,
          precioAnterior: producto.precioAnterior,
          precioNuevo: aDecimal(/** @type {string} */ (producto.cambios.precio)).toFixed(2),
        })),
    },
  });
}

/**
 * Crea registros en lotes, para no armar un INSERT gigante.
 * @template T
 * @param {T[]} registros
 * @param {(lote: T[]) => Promise<unknown>} crear
 */
async function crearEnLotes(registros, crear) {
  for (let inicio = 0; inicio < registros.length; inicio += REGISTROS_POR_LOTE) {
    await crear(registros.slice(inicio, inicio + REGISTROS_POR_LOTE));
  }
}

/**
 * Resumen para la pantalla: los conteos, los errores y los primeros cambios.
 * @param {PlanDeImportacion} plan
 * @param {'revisar' | 'aplicar'} modo
 * @param {string[]} columnasIgnoradas
 */
function resumenDelPlan(plan, modo, columnasIgnoradas) {
  return {
    modo,
    filas: plan.filas,
    nuevos: plan.nuevos.length,
    actualizados: plan.actualizados.length,
    sinCambios: plan.sinCambios,
    conErrores: plan.errores.length,
    categoriasNuevas: plan.categoriasNuevas,
    existenciasIgnoradas: plan.existenciasIgnoradas,
    columnasIgnoradas,
    errores: plan.errores.slice(0, MAXIMO_EN_EL_RESUMEN),
    cambios: [
      ...plan.nuevos.map((producto) => ({
        fila: producto.fila,
        nombre: producto.nombre,
        accion: 'nuevo',
        campos: [],
      })),
      ...plan.actualizados.map((producto) => ({
        fila: producto.fila,
        nombre: producto.nombre,
        accion: 'actualizado',
        campos: [
          ...Object.keys(producto.cambios),
          ...(producto.codigosNuevos.length > 0 ? ['codigos'] : []),
        ],
      })),
    ]
      .sort((a, b) => a.fila - b.fila)
      .slice(0, MAXIMO_EN_EL_RESUMEN),
  };
}

// ───────────────────────────── Exportar ─────────────────────────────

/**
 * El catálogo completo (también los inactivos) en Excel, por categoría y nombre.
 * @param {DatosSesion} sesion
 * @returns {Promise<Buffer>}
 */
export async function exportarProductos(sesion) {
  const productos = await conNegocio(sesion.tenantId, (tx) =>
    tx.producto.findMany({
      orderBy: [
        { categoria: { orden: 'asc' } },
        { categoria: { nombre: 'asc' } },
        { nombre: 'asc' },
      ],
      include: {
        categoria: { select: { nombre: true } },
        codigos: { orderBy: { codigo: 'asc' }, select: { codigo: true } },
      },
    }),
  );
  return escribirExcelDeProductos(
    productos.map((producto) => ({
      ...producto,
      categoria: producto.categoria.nombre,
      codigos: producto.codigos.map((codigo) => codigo.codigo),
    })),
  );
}
