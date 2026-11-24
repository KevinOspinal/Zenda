// @ts-check
// Datos del recibo de venta listos para mostrar: su número, cada producto con su valor, los
// pagos con su cambio, el total pagado y quién atendió. Y las medidas del papel en que se imprime (el rollo
// de la impresora térmica) para el recibo y la precuenta. Los valores vienen del API; aquí solo se multiplican y
// se restan para mostrarlos.
import { aDecimal } from './dinero.js';
import { textoDeOpciones } from './opciones.js';
import { tipoDelPedido } from './pedidos.js';

/**
 * Número del recibo con seis cifras: 123 → "000123".
 * @param {number} numero
 */
export function numeroDeRecibo(numero) {
  return String(numero).padStart(6, '0');
}

/**
 * Cada producto del pedido con su valor (cantidad × precio, con las adiciones incluidas) y el
 * texto de sus opciones ("3/4 · Queso +$ 2.160"; vacío si no tiene). En SuperZenda trae también
 * lo que le descontó una promoción y cuál fue (el recibo lo muestra debajo, en negativo).
 * @param {any} pedido Pedido completo (forma del API).
 */
export function lineasDelRecibo(pedido) {
  return (pedido.items ?? []).map((/** @type {any} */ item) => ({
    id: item.id,
    cantidad: item.cantidad,
    nombre: item.producto.nombre,
    opciones: textoDeOpciones(item.opciones),
    notas: item.notas ?? null,
    valor: aDecimal(item.precioUnitario).times(item.cantidad),
    descuento: aDecimal(item.descuento ?? 0),
    promocion: item.promocion?.nombre ?? null,
  }));
}

/**
 * Los pagos con el cambio de cada uno: solo en efectivo, cuando el cliente entregó más.
 * @param {any} pedido
 */
export function pagosDelRecibo(pedido) {
  return (pedido.pagos ?? []).map((/** @type {any} */ pago) => {
    const cambio = pago.recibido ? aDecimal(pago.recibido).minus(pago.monto) : null;
    return { ...pago, cambio: cambio && cambio.greaterThan(0) ? cambio : null };
  });
}

/**
 * Lo que pagó el cliente en total: la cuenta más la propina voluntaria.
 * @param {{ total: string, propina?: string | null }} pedido
 */
export function totalPagadoDelRecibo(pedido) {
  return aDecimal(pedido.total).plus(aDecimal(pedido.propina ?? 0));
}

/**
 * Quién tomó el pedido, para el recibo y la precuenta: "Mesero: Laura Pérez" en una mesa y
 * "Atendió: Camilo Torres" en mostrador y domicilio (ahí lo toma la caja). Null si no se sabe.
 * @param {any} pedido Pedido completo (forma del API), con `mesero: { nombre }`.
 * @returns {string | null}
 */
export function quienAtendio(pedido) {
  const nombre = pedido.mesero?.nombre?.trim();
  if (!nombre) return null;
  return `${tipoDelPedido(pedido) === 'mesa' ? 'Mesero' : 'Atendió'}: ${nombre}`;
}

// ───────────────────────────── El papel ─────────────────────────────
// Los recibos salen como los de un supermercado: en el rollo de una impresora térmica, de
// 80 mm de ancho (el más común) o de 58 mm (impresoras pequeñas), y tan largos como su
// contenido. La impresora no alcanza los bordes del rollo: imprime 72 mm en el de 80 y 48 mm
// en el de 58, centrados.

/**
 * @typedef {'80' | '58'} AnchoDePapel
 * @typedef {{ ancho: number, imprimible: number, letra: number }} PapelDeRecibo Medidas del
 *   rollo y de lo que se alcanza a imprimir, en milímetros, y el tamaño de la letra, en
 *   píxeles: 12 px en el de 80 mm dejan unos 40 caracteres por renglón, como un tiquete.
 */

/** @type {Readonly<Record<AnchoDePapel, PapelDeRecibo>>} */
export const PAPELES_DE_RECIBO = Object.freeze({
  80: { ancho: 80, imprimible: 72, letra: 12 },
  58: { ancho: 58, imprimible: 48, letra: 10 },
});

/** Espacio arriba y abajo del recibo, en milímetros. */
const MARGEN_VERTICAL_MM = 3;

/**
 * Espacio de más al final de la hoja, en milímetros: el texto puede medir un poco distinto en
 * el papel que en la pantalla, y sin este espacio el último renglón pasaría a otra hoja. También
 * deja dónde cortar el papel.
 */
const ESPACIO_FINAL_MM = 8;

/** Milímetros por píxel: 96 píxeles por pulgada y 25,4 mm por pulgada. */
const MM_POR_PIXEL = 25.4 / 96;

/**
 * Medidas del papel elegido en el dispositivo; si no se reconoce, el de 80 mm.
 * @param {string} ancho "80" o "58".
 * @returns {PapelDeRecibo}
 */
export function papelDelRecibo(ancho) {
  return PAPELES_DE_RECIBO[/** @type {AnchoDePapel} */ (ancho)] ?? PAPELES_DE_RECIBO[80];
}

/**
 * Estilo del recibo (y de la precuenta) en su papel: todo el ancho del rollo, con la letra de
 * ese papel y el texto centrado en lo que se alcanza a imprimir.
 * @param {string} ancho "80" o "58".
 */
export function estiloDelPapel(ancho) {
  const papel = papelDelRecibo(ancho);
  const margenDeLado = (papel.ancho - papel.imprimible) / 2;
  return {
    width: `${papel.ancho}mm`,
    padding: `${MARGEN_VERTICAL_MM}mm ${margenDeLado}mm`,
    fontSize: `${papel.letra}px`,
  };
}

/**
 * La hoja a la medida del recibo: el ancho del rollo y el largo de lo que se imprime (más un
 * espacio para cortar), sin márgenes. Por ejemplo "@page { size: 80mm 152mm; margin: 0; }".
 * @param {string} ancho "80" o "58".
 * @param {number} altoEnPixeles Alto del recibo dibujado.
 */
export function hojaDelRecibo(ancho, altoEnPixeles) {
  const papel = papelDelRecibo(ancho);
  const largo = Math.ceil(altoEnPixeles * MM_POR_PIXEL + ESPACIO_FINAL_MM);
  return `@page { size: ${papel.ancho}mm ${largo}mm; margin: 0; }`;
}
