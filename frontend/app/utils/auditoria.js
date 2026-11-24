// @ts-check
// Cómo se muestra el detalle de un registro de la auditoría: el nombre legible de cada dato y su
// valor en una línea. Son funciones puras, para probarlas fácil (tests/unit/auditoria.test.js).
import { formatearCantidad, formatearPesos } from './dinero.js';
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
});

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
]);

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
    const enUnaLinea = enPesos ? formatearPesos(String(valor)) : valorEnUnaLinea(valor);
    if (enUnaLinea === null) return [];
    return [
      {
        nombre: NOMBRES_DETALLE[/** @type {keyof typeof NOMBRES_DETALLE} */ (clave)] ?? clave,
        valor: enUnaLinea,
      },
    ];
  });
}
