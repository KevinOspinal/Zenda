// @ts-check
// Cómo se muestra el detalle de un registro de la auditoría: el nombre legible de cada dato y su
// valor en una línea. Son funciones puras, para probarlas fácil (tests/unit/auditoria.test.js).
import { CAUSAS_MERMA, FORMAS_DE_PAGO_COMPRA, METODOS_PAGO_PROVEEDOR } from './compras.js';
import { aDecimal, formatearCantidad, formatearPesos } from './dinero.js';
import { esSuscripcionGuardada, resumenDeSuscripcion } from './suscripcion.js';

/** Nombres legibles de los datos que guarda cada registro. */
export const NOMBRES_DETALLE = Object.freeze({
  anterior: 'Antes',
  nuevo: 'Ahora',
  motivo: 'Motivo',
  total: 'Total',
  estadoAnterior: 'Estado anterior',
  efectivoEsperado: 'Efectivo esperado',
  montoContado: 'Contado',
  diferencia: 'Diferencia',
  cantidad: 'Cantidad',
  rol: 'Rol',
  llaveAnterior: 'Llave antes',
  llaveNueva: 'Llave ahora',
  qrAnterior: 'QR antes',
  qrNuevo: 'QR ahora',
  producto: 'Producto',
  precioAnterior: 'Precio antes',
  precioNuevo: 'Precio ahora',
  productosActualizados: 'Productos ajustados',
  // Precios en bloque e importación de productos (SuperZenda).
  forma: 'Forma',
  cambio: 'Cambio',
  redondeo: 'Redondeo',
  categoria: 'Categoría',
  productos: 'Productos',
  nuevos: 'Nuevos',
  actualizados: 'Actualizados',
  opcionesActualizadas: 'Opciones ajustadas',
  nota: 'Nota',
  // La caja rápida (SuperZenda): quién autorizó y si el PIN se creó por primera vez.
  autorizadoPor: 'Autorizó',
  primeraVez: 'Primera vez',
  // Varias cajas (SuperZenda): de qué caja y el efectivo que salió.
  caja: 'Caja',
  monto: 'Valor',
  retiros: 'Retiros',
  egresos: 'Egresos',
  // Mercancía (SuperZenda): compras, pagos a proveedores, mermas y conteos.
  proveedor: 'Proveedor',
  numeroFactura: 'Factura',
  formaPago: 'Pago',
  venceEl: 'Vence',
  costosCambiados: 'Costos que cambiaron',
  metodo: 'Método',
  saldoAnterior: 'Debía',
  saldoNuevo: 'Queda debiendo',
  causa: 'Causa',
  valor: 'Valor al costo',
  stockAnterior: 'Existencias antes',
  stockNuevo: 'Existencias ahora',
  ajustados: 'Ajustados',
  diferencias: 'Diferencias',
  // Fiado (SuperZenda): abonos y cupos.
  cliente: 'Cliente',
  cupoAnterior: 'Cupo antes',
  cupoNuevo: 'Cupo ahora',
  saldo: 'Debe',
});

/** Cupos de fiado: null es que no se le fía. */
const CLAVES_DE_CUPO = new Set(['cupoAnterior', 'cupoNuevo']);

/** Los datos que son dinero: se muestran en pesos ("$ 9.800" y no "9800.00"). */
const CLAVES_EN_PESOS = new Set([
  'total',
  'efectivoEsperado',
  'montoContado',
  'diferencia',
  'precioAnterior',
  'precioNuevo',
  'monto',
  'retiros',
  'egresos',
  'saldoAnterior',
  'saldoNuevo',
  'valor',
  'cupoAnterior',
  'cupoNuevo',
  'saldo',
]);

/** Los datos que guardan una clave ("credito", "vencido"): se muestran con su nombre. */
const NOMBRES_DE_VALORES = Object.freeze({
  formaPago: (/** @type {string} */ clave) =>
    FORMAS_DE_PAGO_COMPRA[/** @type {keyof typeof FORMAS_DE_PAGO_COMPRA} */ (clave)]?.etiqueta,
  causa: (/** @type {string} */ clave) =>
    CAUSAS_MERMA[/** @type {keyof typeof CAUSAS_MERMA} */ (clave)]?.etiqueta,
  metodo: (/** @type {string} */ clave) =>
    METODOS_PAGO_PROVEEDOR.find((metodo) => metodo.value === clave)?.label,
});

/**
 * Una diferencia de un conteo, como la guarda la auditoría.
 * @param {unknown} valor
 * @returns {valor is { producto: string, antes: string, contado: string, diferencia: string }}
 */
function esDiferenciaDeConteo(valor) {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    typeof (/** @type {any} */ (valor).producto) === 'string' &&
    typeof (/** @type {any} */ (valor).diferencia) === 'string'
  );
}

/**
 * Las diferencias de un conteo: "Arroz Diana: 12 → 10 (−2) · Aceite: 5 → 6 (+1)".
 * @param {{ producto: string, antes: string, contado: string, diferencia: string }[]} lista
 */
function diferenciasEnUnaLinea(lista) {
  return lista
    .map((item) => {
      const diferencia = aDecimal(item.diferencia);
      const signo = diferencia.isNegative() ? '−' : '+';
      return `${item.producto}: ${formatearCantidad(item.antes)} → ${formatearCantidad(item.contado)} (${signo}${formatearCantidad(diferencia.abs().toString())})`;
    })
    .join(' · ');
}

/**
 * Un producto quitado en la caja, como lo guarda la auditoría.
 * @param {unknown} valor
 * @returns {valor is { nombre: string, cantidad: string, valor: string }}
 */
function esProductoQuitado(valor) {
  return (
    typeof valor === 'object' &&
    valor !== null &&
    typeof (/** @type {any} */ (valor).nombre) === 'string' &&
    typeof (/** @type {any} */ (valor).cantidad) === 'string'
  );
}

/**
 * El valor de un dato en una línea, o null si no se muestra (objetos que no se conocen).
 * @param {unknown} valor
 * @returns {string | null}
 */
function valorEnUnaLinea(valor) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (esSuscripcionGuardada(valor)) return resumenDeSuscripcion(valor);
  if (Array.isArray(valor) && valor.length && valor.every(esDiferenciaDeConteo)) {
    return diferenciasEnUnaLinea(valor);
  }
  // Lo quitado en la caja: "2 × Leche entera ($ 8.400) · 1,25 × Tomate ($ 6.000)".
  if (Array.isArray(valor) && valor.length && valor.every(esProductoQuitado)) {
    return valor
      .map(
        (producto) =>
          `${formatearCantidad(producto.cantidad)} × ${producto.nombre}` +
          (producto.valor ? ` (${formatearPesos(producto.valor)})` : ''),
      )
      .join(' · ');
  }
  // Quien autorizó: { id, nombre }.
  if (typeof valor === 'object' && typeof (/** @type {any} */ (valor).nombre) === 'string') {
    return /** @type {any} */ (valor).nombre;
  }
  if (typeof valor === 'object') return null;
  return String(valor);
}

/**
 * Datos del registro listos para mostrar. Los objetos que no se conocen se omiten.
 * @param {Record<string, unknown> | null} detalle
 * @returns {{ nombre: string, valor: string }[]}
 */
export function lineasDeDetalle(detalle) {
  return Object.entries(detalle ?? {}).flatMap(([clave, valor]) => {
    const enPesos = CLAVES_EN_PESOS.has(clave) && /^-?\d+(\.\d+)?$/.test(String(valor));
    const nombreDelValor =
      typeof valor === 'string'
        ? NOMBRES_DE_VALORES[/** @type {keyof typeof NOMBRES_DE_VALORES} */ (clave)]?.(valor)
        : undefined;
    const enUnaLinea = enPesos
      ? formatearPesos(String(valor))
      : CLAVES_DE_CUPO.has(clave) && valor === null
        ? 'Sin cupo'
        : (nombreDelValor ?? valorEnUnaLinea(valor));
    if (enUnaLinea === null) return [];
    return [
      {
        nombre: NOMBRES_DETALLE[/** @type {keyof typeof NOMBRES_DETALLE} */ (clave)] ?? clave,
        valor: enUnaLinea,
      },
    ];
  });
}
