// @ts-check
// Lógica de las compras a proveedores de SuperZenda que no depende de la pantalla:
// - Las líneas de una compra mientras se registra (agregar, cambiar cantidad y costo, revisar),
//   su valor y el total, con las mismas cuentas del backend: cantidad × costo al centavo "a la
//   par" y el total es la suma de las líneas. Lo que se guarda es lo que responde el API.
// - El margen que deja el costo nuevo con el precio de venta actual y un precio sugerido para un
//   margen deseado (ayuda visual: el precio incluye los impuestos, si el negocio los cobra).
// - El estado de pago de una compra y cuándo vence, en palabras.
// - Las causas de una merma.
// Son funciones puras, sin Vue ni el API, para probarlas fácil (tests/unit/compras.test.js).
import { Decimal, aDecimal, sumar } from './dinero.js';
import { diaEnColombia } from './fechas.js';
import { datosDeUnidad } from './productos.js';

/** @typedef {import('./productos.js').UnidadVenta} UnidadVenta */
/** @typedef {import('./estados.js').Apariencia} Apariencia */

/**
 * Una línea de la compra en la pantalla.
 * @typedef {object} LineaDeCompra
 * @property {string} productoId
 * @property {string} nombre
 * @property {string | null} marca
 * @property {UnidadVenta} unidad
 * @property {string} precio Precio de venta actual (para ver el margen).
 * @property {string | null} costoAnterior El costo que tenía el producto (null si no tenía).
 * @property {boolean} controlaStock Si no, la compra no le suma existencias.
 * @property {string} cantidad Como se escribe en el campo (con punto o coma decimal).
 * @property {string} costo Costo de una unidad, como se escribe en el campo.
 */

/** Productos distintos que puede traer una compra (como en el backend). */
export const MAXIMO_LINEAS_COMPRA = 300;

/** Margen con el que se sugiere el precio de venta si no se elige otro. */
export const MARGEN_SUGERIDO = 20;

/** A cuántos pesos se redondea hacia arriba un precio sugerido. */
const REDONDEO_DEL_PRECIO = 50;

const MAXIMO_CANTIDAD = new Decimal('999999.999');

// ───────────────────────────── Líneas de la compra ─────────────────────────────

/**
 * Texto de un campo numérico con punto decimal ("1,5" → "1.5"), sin espacios.
 * @param {string | number} texto
 */
export function normalizarNumero(texto) {
  return String(texto).trim().replace(',', '.');
}

/**
 * Agrega un producto a la compra. Si ya estaba, le suma una unidad (lo que se vende por
 * unidades) y la línea sube al principio; si no, entra arriba con el costo que tenía.
 * @param {LineaDeCompra[]} lineas
 * @param {{ id: string, nombre: string, marca?: string | null, unidad?: string,
 *   precio: string, costo?: string | null, controlaStock?: boolean }} producto Como lo manda
 *   GET /productos/codigo/:codigo o /productos/buscar.
 * @returns {{ lineas: LineaDeCompra[] } | { error: string }}
 */
export function agregarALaCompra(lineas, producto) {
  const existente = lineas.find((linea) => linea.productoId === producto.id);
  if (existente) {
    const aGranel = datosDeUnidad(existente.unidad).aGranel;
    const cantidad = aGranel ? existente.cantidad : sumarUno(existente.cantidad);
    const actualizada = { ...existente, cantidad };
    return { lineas: [actualizada, ...lineas.filter((linea) => linea !== existente)] };
  }
  if (lineas.length >= MAXIMO_LINEAS_COMPRA) {
    return { error: `Una compra tiene máximo ${MAXIMO_LINEAS_COMPRA} productos.` };
  }
  const unidad = /** @type {UnidadVenta} */ (producto.unidad ?? 'unidad');
  /** @type {LineaDeCompra} */
  const nueva = {
    productoId: producto.id,
    nombre: producto.nombre,
    marca: producto.marca ?? null,
    unidad,
    precio: producto.precio,
    costoAnterior: producto.costo ?? null,
    controlaStock: Boolean(producto.controlaStock),
    // Lo que se pesa se escribe; lo que va por unidades empieza en 1.
    cantidad: datosDeUnidad(unidad).aGranel ? '' : '1',
    costo: producto.costo ? montoSinCeros(producto.costo) : '',
  };
  return { lineas: [nueva, ...lineas] };
}

/** @param {string} cantidad */
function sumarUno(cantidad) {
  const limpia = normalizarNumero(cantidad);
  return /^\d+$/.test(limpia) ? String(Number(limpia) + 1) : cantidad;
}

/**
 * Un monto sin ceros de más: "4200.00" → "4200", "4200.50" → "4200.5".
 * @param {string} monto
 */
function montoSinCeros(monto) {
  return aDecimal(monto).toString();
}

/**
 * El problema de la cantidad de una línea, o null si está bien. Lo que se vende por unidades
 * va sin decimales; lo que se pesa admite hasta 3.
 * @param {Pick<LineaDeCompra, 'cantidad' | 'unidad'>} linea
 */
export function problemaDeCantidadComprada({ cantidad, unidad }) {
  const limpia = normalizarNumero(cantidad);
  if (!limpia) return 'Escribe cuánto llegó';
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(limpia) || aDecimal(limpia).lessThanOrEqualTo(0)) {
    return 'Cantidad no válida';
  }
  if (!datosDeUnidad(unidad).aGranel && !aDecimal(limpia).isInteger()) {
    return 'Sin decimales: va por unidades';
  }
  if (aDecimal(limpia).greaterThan(MAXIMO_CANTIDAD)) return 'Cantidad demasiado grande';
  return null;
}

/**
 * El problema del costo de una línea, o null si está bien. Puede ser $ 0 (una bonificación).
 * @param {Pick<LineaDeCompra, 'costo'>} linea
 */
export function problemaDeCosto({ costo }) {
  const limpio = normalizarNumero(costo);
  if (!limpio) return 'Escribe el costo';
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(limpio)) return 'Costo no válido (sin puntos de miles)';
  return null;
}

/**
 * Lo que vale una línea: cantidad × costo al centavo, "a la par" (como el backend). Null si la
 * cantidad o el costo no son válidos todavía.
 * @param {Pick<LineaDeCompra, 'cantidad' | 'costo' | 'unidad'>} linea
 */
export function subtotalDeCompra(linea) {
  if (problemaDeCantidadComprada(linea) || problemaDeCosto(linea)) return null;
  return aDecimal(normalizarNumero(linea.cantidad))
    .times(normalizarNumero(linea.costo))
    .toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
}

/**
 * Total de la compra: la suma de las líneas que ya tienen valor.
 * @param {LineaDeCompra[]} lineas
 */
export function totalDeCompra(lineas) {
  return sumar(lineas.map((linea) => subtotalDeCompra(linea) ?? 0));
}

/**
 * Indica si la compra se puede enviar: tiene productos, todas sus líneas están bien y no vale
 * $ 0 (el API la rechaza).
 * @param {LineaDeCompra[]} lineas
 */
export function compraLista(lineas) {
  return (
    lineas.length > 0 &&
    lineas.every((linea) => subtotalDeCompra(linea) !== null) &&
    totalDeCompra(lineas).greaterThan(0)
  );
}

/**
 * Las líneas como las espera POST /compras.
 * @param {LineaDeCompra[]} lineas
 */
export function itemsDeCompraParaApi(lineas) {
  return lineas.map((linea) => ({
    productoId: linea.productoId,
    cantidad: normalizarNumero(linea.cantidad),
    costoUnitario: normalizarNumero(linea.costo),
  }));
}

/**
 * Cómo cambió el costo de una línea frente al que tenía el producto: sube, baja, igual o
 * nuevo (no tenía costo). Null si el costo escrito no es válido.
 * @param {Pick<LineaDeCompra, 'costo' | 'costoAnterior'>} linea
 * @returns {'sube' | 'baja' | 'igual' | 'nuevo' | null}
 */
export function cambioDeCosto(linea) {
  if (problemaDeCosto(linea)) return null;
  const nuevo = aDecimal(normalizarNumero(linea.costo));
  // Una bonificación a $ 0 no cambia el costo del producto.
  if (nuevo.isZero()) return 'igual';
  if (!linea.costoAnterior) return 'nuevo';
  const comparacion = nuevo.comparedTo(aDecimal(linea.costoAnterior));
  if (comparacion > 0) return 'sube';
  if (comparacion < 0) return 'baja';
  return 'igual';
}

// ───────────────────────────── Margen y precio sugerido ─────────────────────────────

/**
 * El precio de venta para ganar un margen sobre el precio: costo ÷ (1 − margen), redondeado
 * hacia arriba a $ 50. Null si el costo no es válido o el margen no tiene sentido.
 * @param {string} costo
 * @param {number | string} margen Porcentaje (20 = 20 %), menor que 100.
 */
export function precioSugerido(costo, margen) {
  const limpio = normalizarNumero(costo);
  const porcentaje = normalizarNumero(String(margen));
  if (!/^\d+(\.\d+)?$/.test(limpio) || !/^\d{1,2}(\.\d+)?$/.test(porcentaje)) return null;
  const valor = aDecimal(limpio);
  if (valor.lessThanOrEqualTo(0)) return null;
  const precio = valor.dividedBy(aDecimal(1).minus(aDecimal(porcentaje).dividedBy(100)));
  return precio
    .dividedBy(REDONDEO_DEL_PRECIO)
    .toDecimalPlaces(0, Decimal.ROUND_CEIL)
    .times(REDONDEO_DEL_PRECIO)
    .toString();
}

// ───────────────────────────── Estado del pago ─────────────────────────────

/** @typedef {'pagada' | 'por_pagar' | 'vencida'} EstadoDePago */

/**
 * Apariencia de cada estado de pago de una compra.
 * @type {Readonly<Record<EstadoDePago, Apariencia>>}
 */
export const ESTADOS_DE_PAGO = Object.freeze({
  vencida: { etiqueta: 'Vencida', color: 'error', icono: 'i-lucide-calendar-x' },
  por_pagar: { etiqueta: 'Por pagar', color: 'warning', icono: 'i-lucide-calendar-clock' },
  pagada: { etiqueta: 'Pagada', color: 'success', icono: 'i-lucide-circle-check' },
});

/** Formas de pago de una compra. */
export const FORMAS_DE_PAGO_COMPRA = Object.freeze({
  contado: { etiqueta: 'De contado', ayuda: 'Se pagó al recibirla', icono: 'i-lucide-banknote' },
  credito: {
    etiqueta: 'A crédito',
    ayuda: 'Queda por pagar hasta la fecha',
    icono: 'i-lucide-calendar-clock',
  },
});

/** Métodos con los que se le paga a un proveedor (los mismos de los cobros). */
export const METODOS_PAGO_PROVEEDOR = Object.freeze([
  { value: 'transferencia', label: 'Transferencia', icon: 'i-lucide-landmark' },
  { value: 'efectivo', label: 'Efectivo', icon: 'i-lucide-banknote' },
  { value: 'tarjeta', label: 'Tarjeta', icon: 'i-lucide-credit-card' },
  { value: 'otro', label: 'Otro', icon: 'i-lucide-ellipsis' },
]);

/**
 * Cuándo vence una compra, en palabras: "Vence hoy", "Vence mañana", "Vence en 5 días",
 * "Venció ayer", "Venció hace 3 días". Vacío si no debe nada.
 * @param {number | null} dias Días para vencer (negativo si ya venció), como los manda el API.
 */
export function textoDeVencimiento(dias) {
  if (dias === null || dias === undefined) return '';
  if (dias === 0) return 'Vence hoy';
  if (dias === 1) return 'Vence mañana';
  if (dias > 1) return `Vence en ${dias} días`;
  if (dias === -1) return 'Venció ayer';
  return `Venció hace ${-dias} días`;
}

/**
 * Fecha de un día sin hora (AAAA-MM-DD) más unos días, para proponer el vencimiento de una
 * compra a crédito con el plazo del proveedor.
 * @param {string} dia AAAA-MM-DD
 * @param {number} dias
 */
export function sumarDiasA(dia, dias) {
  const fecha = new Date(`${dia}T12:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}

/**
 * Días de hoy (en Colombia) a una fecha AAAA-MM-DD: 0 si es hoy, negativo si ya pasó.
 * @param {string} dia AAAA-MM-DD
 * @param {string} [hoy] AAAA-MM-DD; por defecto, hoy.
 */
export function diasHasta(dia, hoy = diaEnColombia()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null;
  const UN_DIA_MS = 24 * 60 * 60 * 1000;
  return Math.round(
    (new Date(`${dia}T12:00:00Z`).getTime() - new Date(`${hoy}T12:00:00Z`).getTime()) / UN_DIA_MS,
  );
}

/**
 * El problema de un pago a un proveedor, o null si está bien: mayor que cero y no más de lo
 * que se debe (ni un centavo).
 * @param {string} monto Como se escribe en el campo.
 * @param {string} saldo Lo que se debe, como lo manda el API.
 */
export function problemaDelPagoAProveedor(monto, saldo) {
  const limpio = normalizarNumero(monto);
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(limpio) || aDecimal(limpio).isZero()) {
    return 'Escribe cuánto se paga';
  }
  if (aDecimal(limpio).greaterThan(aDecimal(saldo))) return 'Es más de lo que se debe';
  return null;
}

// ───────────────────────────── Mermas ─────────────────────────────

/** @typedef {'vencido' | 'danado' | 'consumo_interno' | 'otro'} CausaMerma */

/**
 * Por qué se pierde la mercancía. "Otro" pide una nota (el API la exige).
 * @type {Readonly<Record<CausaMerma, { etiqueta: string, icono: string, ayuda: string }>>}
 */
export const CAUSAS_MERMA = Object.freeze({
  vencido: { etiqueta: 'Vencido', icono: 'i-lucide-calendar-x', ayuda: 'Pasó la fecha' },
  danado: { etiqueta: 'Dañado', icono: 'i-lucide-package-x', ayuda: 'Roto, abierto o golpeado' },
  consumo_interno: {
    etiqueta: 'Consumo interno',
    icono: 'i-lucide-coffee',
    ayuda: 'Lo usó el negocio',
  },
  otro: { etiqueta: 'Otro', icono: 'i-lucide-circle-help', ayuda: 'Explica qué pasó' },
});

/** El nombre de cada tipo de movimiento del kardex. */
export const TIPOS_DEL_KARDEX = Object.freeze({
  compra: { etiqueta: 'Compra', icono: 'i-lucide-truck' },
  venta: { etiqueta: 'Venta', icono: 'i-lucide-shopping-cart' },
  ajuste: { etiqueta: 'Ajuste', icono: 'i-lucide-scale' },
  merma: { etiqueta: 'Merma', icono: 'i-lucide-trash-2' },
  conteo: { etiqueta: 'Conteo', icono: 'i-lucide-clipboard-check' },
});

/**
 * De dónde vino un movimiento del kardex, en una línea: "Distribuidora El Trigal · FE-100",
 * "Dañado · Bolsas rotas", "Venta anulada", "Góndola de granos".
 * @param {{ tipo: string, motivo: string | null, causaMerma: CausaMerma | null,
 *   compra: { numeroFactura: string | null, proveedor: { nombre: string } } | null }} movimiento
 */
export function origenDelMovimiento(movimiento) {
  if (movimiento.compra) {
    return [movimiento.compra.proveedor.nombre, movimiento.compra.numeroFactura]
      .filter(Boolean)
      .join(' · ');
  }
  if (movimiento.causaMerma) {
    return [CAUSAS_MERMA[movimiento.causaMerma].etiqueta, movimiento.motivo]
      .filter(Boolean)
      .join(' · ');
  }
  return movimiento.motivo ?? '';
}
