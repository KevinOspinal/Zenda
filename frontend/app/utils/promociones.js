// @ts-check
// Las promociones de SuperZenda en la caja y en su pantalla, sin Vue ni el API:
// - La misma cuenta del backend (calculoPromociones.js y aplicarPromociones): a cada producto
//   de la venta, la promoción que más le descuenta contando toda su cantidad; el descuento se
//   redondea a pesos enteros y se reparte entre sus líneas en orden. Si la cuenta no coincide,
//   el API responde TOTAL_CAMBIO y la caja se pone al día.
// - Cómo se lee cada promoción ("Lleve 3 pague 2") y su estado.
// Se prueban en tests/unit/promociones.test.js.
import { Decimal, aDecimal, formatearPesos, sumar } from './dinero.js';
import { formatearExistencias, precioConUnidad } from './productos.js';

/**
 * Una promoción como la manda GET /promociones/hoy (y GET /promociones, con más datos).
 * @typedef {object} PromocionDeHoy
 * @property {string} id
 * @property {string} productoId
 * @property {string} nombre
 * @property {'descuento' | 'lleve_pague' | 'precio_por_cantidad'} tipo
 * @property {string | null} porcentaje
 * @property {number | null} lleve
 * @property {number | null} pague
 * @property {string | null} cantidadMinima
 * @property {string | null} precioPromocion
 */

/**
 * Lo que una promoción le quita a una línea de la venta.
 * @typedef {{ descuento: Decimal, promocion: PromocionDeHoy }} DescuentoDeLinea
 */

/** @param {Decimal} valor */
const aPesos = (valor) => valor.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

/**
 * Lo que descuenta una promoción a un producto de la venta (0 si no aplica).
 * @param {PromocionDeHoy} promocion
 * @param {{ precio: string, cantidad: import('./dinero.js').ValorDinero, unidad: string }} producto
 */
export function descuentoDeLaPromocion(promocion, { precio, cantidad, unidad }) {
  const valorUnitario = aDecimal(precio);
  const cuantos = aDecimal(cantidad);
  const valorDeLaLinea = valorUnitario.times(cuantos);
  let descuento = new Decimal(0);

  if (promocion.tipo === 'descuento' && promocion.porcentaje) {
    descuento = aPesos(valorDeLaLinea.times(promocion.porcentaje).dividedBy(100));
  }
  // "Lleve 3 pague 2" solo tiene sentido por unidades, no en kilos.
  if (promocion.tipo === 'lleve_pague' && promocion.lleve && promocion.pague) {
    if (unidad === 'unidad') {
      const grupos = cuantos.dividedToIntegerBy(promocion.lleve);
      descuento = grupos.times(promocion.lleve - promocion.pague).times(valorUnitario);
    }
  }
  if (
    promocion.tipo === 'precio_por_cantidad' &&
    promocion.cantidadMinima &&
    promocion.precioPromocion &&
    cuantos.greaterThanOrEqualTo(promocion.cantidadMinima)
  ) {
    const rebaja = valorUnitario.minus(promocion.precioPromocion);
    if (rebaja.greaterThan(0)) descuento = aPesos(rebaja.times(cuantos));
  }
  return Decimal.min(Decimal.max(descuento, 0), aPesos(valorDeLaLinea));
}

/**
 * Los descuentos de cada línea de la venta con las promociones de hoy.
 * @param {Pick<import('./ventaRapida.js').LineaDeVenta,
 *   'id' | 'productoId' | 'precio' | 'cantidad' | 'unidad'>[]} lineas
 * @param {PromocionDeHoy[]} promociones
 * @returns {Map<string, DescuentoDeLinea>} Por id de línea; sin las que no tienen descuento.
 */
export function descuentosDeLaVenta(lineas, promociones) {
  /** @type {Map<string, DescuentoDeLinea>} */
  const porLinea = new Map();
  if (!promociones.length) return porLinea;

  const productoIds = [...new Set(lineas.map((linea) => linea.productoId))];
  for (const productoId of productoIds) {
    const suyas = promociones.filter((promocion) => promocion.productoId === productoId);
    if (!suyas.length) continue;
    const delProducto = lineas.filter((linea) => linea.productoId === productoId);
    const primera = /** @type {(typeof delProducto)[number]} */ (delProducto[0]);
    const cantidad = sumar(delProducto.map((linea) => linea.cantidad));

    // 1. La que más descuenta (no se suman).
    /** @type {{ promocion: PromocionDeHoy, descuento: Decimal } | null} */
    let mejor = null;
    for (const promocion of suyas) {
      const descuento = descuentoDeLaPromocion(promocion, {
        precio: primera.precio,
        cantidad,
        unidad: primera.unidad,
      });
      if (descuento.greaterThan(0) && (!mejor || descuento.greaterThan(mejor.descuento))) {
        mejor = { promocion, descuento };
      }
    }
    if (!mejor) continue;

    // 2. Se reparte entre sus líneas en orden, sin pasar de lo que vale cada una.
    let porRepartir = mejor.descuento;
    for (const linea of delProducto) {
      if (!porRepartir.greaterThan(0)) break;
      const parte = Decimal.min(porRepartir, aDecimal(linea.precio).times(linea.cantidad));
      porLinea.set(linea.id, { descuento: parte, promocion: mejor.promocion });
      porRepartir = porRepartir.minus(parte);
    }
  }
  return porLinea;
}

/**
 * Lo que vale una línea con su descuento: precio × cantidad menos el descuento, redondeado a 2
 * decimales "a la par" (como el backend).
 * @param {Pick<import('./ventaRapida.js').LineaDeVenta, 'precio' | 'cantidad'>} linea
 * @param {Decimal} [descuento]
 */
export function valorConDescuento(linea, descuento = new Decimal(0)) {
  return aDecimal(linea.precio)
    .times(linea.cantidad)
    .minus(descuento)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_EVEN);
}

/**
 * El total de la venta con las promociones de hoy, y cuánto se ahorra el cliente.
 * @param {Pick<import('./ventaRapida.js').LineaDeVenta,
 *   'id' | 'productoId' | 'precio' | 'cantidad' | 'unidad'>[]} lineas
 * @param {PromocionDeHoy[]} promociones
 */
export function totalConPromociones(lineas, promociones) {
  const descuentos = descuentosDeLaVenta(lineas, promociones);
  const total = sumar(
    lineas.map((linea) => valorConDescuento(linea, descuentos.get(linea.id)?.descuento)),
  );
  const ahorro = sumar([...descuentos.values()].map((parte) => parte.descuento));
  return { total, ahorro, descuentos };
}

/**
 * Cómo se lee una promoción: "20 % menos", "Lleve 3 pague 2", "Desde 2 kg a $ 3.000 / kg".
 * @param {Pick<PromocionDeHoy, 'tipo' | 'porcentaje' | 'lleve' | 'pague' | 'cantidadMinima'
 *   | 'precioPromocion'>} promocion
 * @param {string} [unidad] La del producto.
 */
export function describirPromocion(promocion, unidad = 'unidad') {
  if (promocion.tipo === 'descuento') {
    return `${aDecimal(promocion.porcentaje ?? 0)
      .toString()
      .replace('.', ',')} % menos`;
  }
  if (promocion.tipo === 'lleve_pague') return `Lleve ${promocion.lleve} pague ${promocion.pague}`;
  const desde = formatearExistencias(promocion.cantidadMinima ?? '0', unidad);
  const precio = precioConUnidad(formatearPesos(promocion.precioPromocion ?? '0'), unidad);
  return unidad === 'unidad' ? `Desde ${desde}, a ${precio} c/u` : `Desde ${desde}, a ${precio}`;
}

/** Los tipos de promoción para el formulario. */
export const TIPOS_PROMOCION = Object.freeze({
  descuento: {
    etiqueta: 'Porcentaje de descuento',
    descripcion: 'Un porcentaje menos sobre el precio.',
    icono: 'i-lucide-percent',
  },
  lleve_pague: {
    etiqueta: 'Lleve y pague',
    descripcion: 'Lleve 3 pague 2. Solo productos por unidad.',
    icono: 'i-lucide-gift',
  },
  precio_por_cantidad: {
    etiqueta: 'Precio por cantidad',
    descripcion: 'Desde cierta cantidad, cada unidad o kilo vale menos.',
    icono: 'i-lucide-layers',
  },
});

/** El estado de una promoción hoy, como lo manda GET /promociones. */
export const ESTADOS_PROMOCION = Object.freeze({
  vigente: { etiqueta: 'Vigente', color: 'success', icono: 'i-lucide-circle-check' },
  programada: { etiqueta: 'Programada', color: 'info', icono: 'i-lucide-calendar-clock' },
  vencida: { etiqueta: 'Vencida', color: 'neutral', icono: 'i-lucide-calendar-x' },
  pausada: { etiqueta: 'Pausada', color: 'warning', icono: 'i-lucide-pause' },
});

// ───────────────────────────── El formulario de la gerencia ─────────────────────────────

/**
 * Lo que se escribe en el formulario de una promoción (todo como texto, como en los campos).
 * @typedef {object} FormularioPromocion
 * @property {{ id: string, nombre: string, precio: string, unidad?: string | null } | null} producto
 * @property {string} nombre
 * @property {PromocionDeHoy['tipo']} tipo
 * @property {string} porcentaje
 * @property {string} lleve
 * @property {string} pague
 * @property {string} cantidadMinima
 * @property {string} precioPromocion
 * @property {string} desde AAAA-MM-DD o ''.
 * @property {string} hasta AAAA-MM-DD o ''.
 * @property {boolean} activa
 */

/**
 * El formulario de una promoción nueva, o el de una que ya existe para cambiarla.
 * @param {any} [promocion] Como la manda GET /promociones.
 * @returns {FormularioPromocion}
 */
export function formularioDePromocion(promocion) {
  /** @param {string | null | undefined} valor */
  const texto = (valor) => (valor ? aDecimal(valor).toString() : '');
  return {
    producto: promocion?.producto ?? null,
    nombre: promocion?.nombre ?? '',
    tipo: promocion?.tipo ?? 'descuento',
    porcentaje: texto(promocion?.porcentaje),
    lleve: String(promocion?.lleve ?? 3),
    pague: String(promocion?.pague ?? 2),
    cantidadMinima: texto(promocion?.cantidadMinima),
    precioPromocion: texto(promocion?.precioPromocion),
    desde: promocion?.desde ?? '',
    hasta: promocion?.hasta ?? '',
    activa: promocion?.activa ?? true,
  };
}

/** @param {string} texto */
const esNumero = (texto) => /^\d{1,9}(\.\d{1,3})?$/.test(texto.trim());

/**
 * Lo que no está bien en el formulario, o '' si se puede guardar.
 * @param {FormularioPromocion} formulario
 */
export function problemaDeLaPromocion(formulario) {
  const { producto, tipo } = formulario;
  if (!producto) return 'Elige el producto de la promoción';
  if (!formulario.nombre.trim()) return 'Escribe el nombre que verá el cliente';
  if (formulario.nombre.trim().length > 80) return 'El nombre lleva máximo 80 caracteres';
  const porUnidad = (producto.unidad ?? 'unidad') === 'unidad';

  if (tipo === 'descuento') {
    const valor = formulario.porcentaje.trim();
    if (!/^\d{1,2}(\.\d{1,2})?$/.test(valor) || !aDecimal(valor).greaterThan(0)) {
      return 'El descuento va entre 1 % y 99 %';
    }
  }
  if (tipo === 'lleve_pague') {
    if (!porUnidad) return 'Lleve y pague es solo para productos que se venden por unidad';
    const lleve = Number(formulario.lleve);
    const pague = Number(formulario.pague);
    if (!/^\d{1,2}$/.test(formulario.lleve) || !/^\d{1,2}$/.test(formulario.pague)) {
      return 'Lleve y pague van sin decimales';
    }
    if (lleve < 2 || pague < 1) return 'Lleve desde 2 y pague desde 1';
    if (lleve <= pague) return 'Lleve tiene que ser más que pague';
  }
  if (tipo === 'precio_por_cantidad') {
    const cantidad = formulario.cantidadMinima.trim();
    if (!esNumero(cantidad) || !aDecimal(cantidad).greaterThan(0)) {
      return 'Escribe desde qué cantidad aplica';
    }
    if (porUnidad && !aDecimal(cantidad).isInteger()) return 'La cantidad va sin decimales';
    const precio = formulario.precioPromocion.trim();
    if (!esNumero(precio) || !aDecimal(precio).greaterThan(0)) {
      return 'Escribe el precio de la promoción';
    }
    if (!aDecimal(precio).lessThan(aDecimal(producto.precio))) {
      return `El precio de la promoción tiene que ser menor que ${formatearPesos(producto.precio)}`;
    }
  }
  if (formulario.desde && formulario.hasta && formulario.desde > formulario.hasta) {
    return 'La fecha final no puede ser antes de la inicial';
  }
  return '';
}

/**
 * Lo que se manda a POST /promociones y PUT /promociones/:id: solo los datos de su tipo.
 * @param {FormularioPromocion} formulario
 */
export function promocionParaApi(formulario) {
  const comunes = {
    productoId: formulario.producto?.id ?? '',
    nombre: formulario.nombre.trim(),
    desde: formulario.desde || null,
    hasta: formulario.hasta || null,
    activa: formulario.activa,
  };
  if (formulario.tipo === 'descuento') {
    return { ...comunes, tipo: formulario.tipo, porcentaje: formulario.porcentaje.trim() };
  }
  if (formulario.tipo === 'lleve_pague') {
    return {
      ...comunes,
      tipo: formulario.tipo,
      lleve: Number(formulario.lleve),
      pague: Number(formulario.pague),
    };
  }
  return {
    ...comunes,
    tipo: formulario.tipo,
    cantidadMinima: formulario.cantidadMinima.trim(),
    precioPromocion: formulario.precioPromocion.trim(),
  };
}

/**
 * Un ejemplo de lo que paga el cliente con la promoción, para que la gerencia la revise antes
 * de guardarla: con lo justo para que aplique (1 unidad, las que lleva, o la cantidad mínima).
 * @param {FormularioPromocion} formulario
 * @returns {{ cantidad: string, sinPromocion: Decimal, conPromocion: Decimal } | null}
 */
export function ejemploDeLaPromocion(formulario) {
  const { producto } = formulario;
  if (!producto || problemaDeLaPromocion({ ...formulario, nombre: 'ejemplo' })) return null;
  const unidad = producto.unidad ?? 'unidad';
  const cantidad =
    formulario.tipo === 'lleve_pague'
      ? formulario.lleve
      : formulario.tipo === 'precio_por_cantidad'
        ? aDecimal(formulario.cantidadMinima).toString()
        : '1';
  const datos = promocionParaApi(formulario);
  /** @type {PromocionDeHoy} */
  const promocion = {
    id: '',
    productoId: producto.id,
    nombre: datos.nombre,
    tipo: datos.tipo,
    porcentaje: 'porcentaje' in datos ? datos.porcentaje : null,
    lleve: 'lleve' in datos ? datos.lleve : null,
    pague: 'pague' in datos ? datos.pague : null,
    cantidadMinima: 'cantidadMinima' in datos ? datos.cantidadMinima : null,
    precioPromocion: 'precioPromocion' in datos ? datos.precioPromocion : null,
  };
  const sinPromocion = valorConDescuento({ precio: producto.precio, cantidad });
  const descuento = descuentoDeLaPromocion(promocion, {
    precio: producto.precio,
    cantidad,
    unidad,
  });
  return {
    cantidad,
    sinPromocion,
    conPromocion: valorConDescuento({ precio: producto.precio, cantidad }, descuento),
  };
}
