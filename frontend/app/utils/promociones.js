// @ts-check
// Las promociones en la caja y en su pantalla, sin Vue ni el API:
// - La caja rápida de SuperZenda hace la misma cuenta del backend (calculoPromociones.js y
//   aplicarPromociones): a cada producto de la venta, la promoción que más le descuenta contando
//   toda su cantidad; el descuento se redondea a pesos enteros y se reparte entre sus líneas en
//   orden. Si la cuenta no coincide, el API responde TOTAL_CAMBIO y la caja se pone al día.
// - En un restaurante (Zenda) el descuento lo calcula solo el backend, con todo el pedido, y
//   llega en cada plato. Allí una promoción puede ser de ciertos días y de una franja horaria
//   (la hora feliz).
// - Cómo se lee cada promoción ("Lleve 3 pague 2", "Viernes, de 5:00 p. m. a 7:00 p. m.") y su
//   estado, y el formulario de la gerencia.
// - El menú del mesero: qué promociones rigen ahora en cada plato ("2x1 hasta 7:00 p. m.") y lo
//   que le falta a la mesa para completarlas ("Con 1 más, 1 sale gratis"). Es solo para verlas:
//   el descuento lo sigue calculando el backend.
// Se prueban en tests/unit/promociones.test.js.
import { Decimal, aDecimal, formatearPesos, sumar } from './dinero.js';
import { formatearHora } from './fechas.js';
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
 * @property {string | null} [desde] AAAA-MM-DD o null.
 * @property {string | null} [hasta]
 * @property {number[]} [diasSemana] Restaurantes: 0 = domingo; vacío, todos.
 * @property {string | null} [horaDesde] Restaurantes: HH:MM en hora de Colombia, o null.
 * @property {string | null} [horaHasta]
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
 * Lo que se ahorra el cliente con las promociones en un pedido: la suma del descuento de cada
 * plato, como lo manda el API (solo para mostrarlo; el total ya lo trae descontado).
 * @param {{ descuento?: string | null }[]} items
 */
export function ahorroConPromociones(items) {
  return sumar(items.map((item) => item.descuento ?? 0));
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

/**
 * Los tipos de promoción para el formulario. En un restaurante cambia lo que explica cada uno:
 * el porcentaje cubre también las adiciones del plato y en un 2x1 sale gratis el más barato.
 */
export const TIPOS_PROMOCION = Object.freeze({
  descuento: {
    etiqueta: 'Porcentaje de descuento',
    descripcion: 'Un porcentaje menos sobre el precio.',
    descripcionRestaurante: 'Un porcentaje menos sobre el plato y sus adiciones.',
    icono: 'i-lucide-percent',
  },
  lleve_pague: {
    etiqueta: 'Lleve y pague',
    descripcion: 'Lleve 3 pague 2. Solo productos por unidad.',
    descripcionRestaurante: 'Un 2x1 o un 3x2: sale gratis el más barato.',
    icono: 'i-lucide-gift',
  },
  precio_por_cantidad: {
    etiqueta: 'Precio por cantidad',
    descripcion: 'Desde cierta cantidad, cada unidad o kilo vale menos.',
    descripcionRestaurante: 'Desde cierta cantidad, cada uno vale menos (sin las adiciones).',
    icono: 'i-lucide-layers',
  },
});

// ───────────────────────────── Días y hora feliz (restaurantes) ─────────────────────────────

/** Los días de la semana para elegir, de lunes a domingo. `valor` es el del API: 0 = domingo. */
export const DIAS_SEMANA = Object.freeze([
  { valor: 1, corto: 'Lun', nombre: 'lunes' },
  { valor: 2, corto: 'Mar', nombre: 'martes' },
  { valor: 3, corto: 'Mié', nombre: 'miércoles' },
  { valor: 4, corto: 'Jue', nombre: 'jueves' },
  { valor: 5, corto: 'Vie', nombre: 'viernes' },
  { valor: 6, corto: 'Sáb', nombre: 'sábado' },
  { valor: 0, corto: 'Dom', nombre: 'domingo' },
]);

/**
 * Una hora del día como se lee: "17:00" → "5:00 p. m.".
 * @param {string} hora HH:MM, en hora de Colombia.
 */
export function horaLegible(hora) {
  return formatearHora(`1970-01-01T${hora}:00-05:00`);
}

/**
 * Los días elegidos como se leen: "Viernes", "Viernes y sábado", "De lunes a jueves",
 * "Lunes, miércoles y viernes". '' si son todos (o ninguno, que es lo mismo).
 * @param {number[]} diasSemana
 */
export function describirDias(diasSemana) {
  const elegidos = DIAS_SEMANA.filter((dia) => diasSemana.includes(dia.valor));
  if (!elegidos.length || elegidos.length === DIAS_SEMANA.length) return '';
  const nombres = elegidos.map((dia) => dia.nombre);
  const posiciones = elegidos.map((dia) => DIAS_SEMANA.indexOf(dia));
  const seguidos = posiciones.every((posicion, i) => i === 0 || posicion === posiciones[i - 1] + 1);
  const texto =
    seguidos && nombres.length >= 3
      ? `de ${nombres[0]} a ${nombres.at(-1)}`
      : nombres.length === 1
        ? nombres[0]
        : `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}`;
  return `${texto.charAt(0).toUpperCase()}${texto.slice(1)}`;
}

/**
 * Cuándo rige una promoción dentro de sus fechas: "Viernes y sábado, de 5:00 p. m. a 7:00 p. m.",
 * "Todos los días, de 10:00 p. m. a 2:00 a. m.", "De lunes a jueves". '' si rige todo el día,
 * todos los días (como todas las de SuperZenda).
 * @param {{ diasSemana?: number[], horaDesde?: string | null, horaHasta?: string | null }} promocion
 */
export function describirHorario({ diasSemana = [], horaDesde = null, horaHasta = null }) {
  const dias = describirDias(diasSemana);
  const franja =
    horaDesde && horaHasta ? `de ${horaLegible(horaDesde)} a ${horaLegible(horaHasta)}` : '';
  if (!franja) return dias;
  return `${dias || 'Todos los días'}, ${franja}`;
}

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
 * @property {number[]} diasSemana Restaurantes: los días en que rige (0 = domingo); vacío, todos.
 * @property {string} horaDesde Restaurantes: HH:MM o '' (sin franja, todo el día).
 * @property {string} horaHasta
 * @property {boolean} activa
 */

/**
 * El formulario de una promoción nueva, o el de una que ya existe para cambiarla.
 * @param {any} [promocion] Como la manda GET /promociones.
 * @param {{ restaurante?: boolean }} [ajustes] En un restaurante, una nueva de lleve y pague
 *   arranca en 2x1 (lo más común en una carta); en un supermercado, en 3x2.
 * @returns {FormularioPromocion}
 */
export function formularioDePromocion(promocion, { restaurante = false } = {}) {
  /** @param {string | null | undefined} valor */
  const texto = (valor) => (valor ? aDecimal(valor).toString() : '');
  return {
    producto: promocion?.producto ?? null,
    nombre: promocion?.nombre ?? '',
    tipo: promocion?.tipo ?? 'descuento',
    porcentaje: texto(promocion?.porcentaje),
    lleve: String(promocion?.lleve ?? (restaurante ? 2 : 3)),
    pague: String(promocion?.pague ?? (restaurante ? 1 : 2)),
    cantidadMinima: texto(promocion?.cantidadMinima),
    precioPromocion: texto(promocion?.precioPromocion),
    desde: promocion?.desde ?? '',
    hasta: promocion?.hasta ?? '',
    diasSemana: [...(promocion?.diasSemana ?? [])],
    horaDesde: promocion?.horaDesde ?? '',
    horaHasta: promocion?.horaHasta ?? '',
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
  // La franja (hora feliz) va completa o no va; puede pasar la medianoche (de 10 p. m. a 2 a. m.).
  const { horaDesde = '', horaHasta = '' } = formulario;
  if (Boolean(horaDesde) !== Boolean(horaHasta)) {
    return 'Escribe la hora de inicio y la de fin de la franja';
  }
  if (horaDesde && horaDesde === horaHasta) {
    return 'La franja no puede empezar y terminar a la misma hora';
  }
  return '';
}

/**
 * Lo que se manda a POST /promociones y PUT /promociones/:id: solo los datos de su tipo.
 * @param {FormularioPromocion} formulario
 */
export function promocionParaApi(formulario) {
  const dias = formulario.diasSemana ?? [];
  const comunes = {
    productoId: formulario.producto?.id ?? '',
    nombre: formulario.nombre.trim(),
    desde: formulario.desde || null,
    hasta: formulario.hasta || null,
    // Los siete días son lo mismo que ninguno: todos. Así se guarda más simple.
    diasSemana: dias.length === DIAS_SEMANA.length ? [] : [...dias].sort((a, b) => a - b),
    horaDesde: formulario.horaDesde || null,
    horaHasta: formulario.horaHasta || null,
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

// ───────────────────────────── En el menú del mesero (restaurantes) ─────────────────────────────

/** Colombia está en UTC−5 todo el año. */
const DESFASE_COLOMBIA_MS = 5 * 60 * 60 * 1000;

/** @param {string} hora HH:MM */
const minutoDeLaHora = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));

/**
 * Indica si una promoción rige en un momento, con las mismas reglas del backend
 * (calculoDelRestaurante.js): sus fechas, su día de la semana y su franja, en hora de Colombia.
 * Incluye la hora de inicio y no la de fin. Una franja que pasa la medianoche (de 10:00 p. m. a
 * 2:00 a. m.) es del día en que empieza: el sábado a la 1:00 a. m. todavía es la del viernes.
 * @param {Pick<PromocionDeHoy, 'desde' | 'hasta' | 'diasSemana' | 'horaDesde' | 'horaHasta'>} promocion
 * @param {Date | string} momento
 */
export function rigeEn(promocion, momento) {
  const pared = new Date(new Date(momento).getTime() - DESFASE_COLOMBIA_MS);
  const dia = pared.toISOString().slice(0, 10);
  const diaSemana = pared.getUTCDay();
  const minuto = pared.getUTCHours() * 60 + pared.getUTCMinutes();
  if (promocion.desde && dia < promocion.desde) return false;
  if (promocion.hasta && dia > promocion.hasta) return false;

  let diaDeLaFranja = diaSemana;
  if (promocion.horaDesde && promocion.horaHasta) {
    const desde = minutoDeLaHora(promocion.horaDesde);
    const hasta = minutoDeLaHora(promocion.horaHasta);
    const pasaLaMedianoche = desde > hasta;
    const dentro = pasaLaMedianoche
      ? minuto >= desde || minuto < hasta
      : minuto >= desde && minuto < hasta;
    if (!dentro) return false;
    if (pasaLaMedianoche && minuto < hasta) diaDeLaFranja = (diaSemana + 6) % 7;
  }
  const dias = promocion.diasSemana ?? [];
  return !dias.length || dias.includes(diaDeLaFranja);
}

/**
 * Cómo se lee una promoción en la tarjeta de un plato, corto: "2x1", "20 % menos",
 * "2 o más a $ 18.000 c/u", y hasta qué hora rige si tiene franja ("2x1 hasta 7:00 p. m.").
 * @param {PromocionDeHoy} promocion
 */
export function etiquetaEnElMenu(promocion) {
  const que =
    promocion.tipo === 'lleve_pague'
      ? `${promocion.lleve}x${promocion.pague}`
      : promocion.tipo === 'precio_por_cantidad'
        ? `${aDecimal(promocion.cantidadMinima ?? 0).toString()} o más a ${formatearPesos(promocion.precioPromocion ?? '0')} c/u`
        : describirPromocion(promocion);
  return promocion.horaHasta ? `${que} hasta ${horaLegible(promocion.horaHasta)}` : que;
}

/**
 * Lo que le falta a la mesa para completar una promoción, o '' si no le falta nada (o si no es
 * de las que dependen de cuántas se piden): "Con 1 más, 1 sale gratis", "Con 1 más, quedan a
 * $ 18.000 c/u".
 * @param {PromocionDeHoy} promocion
 * @param {number} unidades Las del plato en el pedido que cuentan para la promoción.
 */
export function loQueFaltaParaLaPromocion(promocion, unidades) {
  if (unidades <= 0) return '';
  if (promocion.tipo === 'lleve_pague' && promocion.lleve && promocion.pague) {
    const sobran = Math.floor(unidades) % promocion.lleve;
    if (!sobran) return '';
    const gratis = promocion.lleve - promocion.pague;
    return `Con ${promocion.lleve - sobran} más, ${gratis} ${gratis === 1 ? 'sale gratis' : 'salen gratis'}`;
  }
  if (promocion.tipo === 'precio_por_cantidad' && promocion.cantidadMinima) {
    const faltan = aDecimal(promocion.cantidadMinima).minus(unidades);
    if (!faltan.greaterThan(0)) return '';
    return `Con ${faltan.toString()} más, quedan a ${formatearPesos(promocion.precioPromocion ?? '0')} c/u`;
  }
  return '';
}

/**
 * Una promoción como se muestra en la tarjeta de un plato del menú.
 * @typedef {{ id: string, nombre: string, etiqueta: string, falta: string }} PromocionEnElMenu
 */

/**
 * Las promociones que rigen ahora en cada plato del menú, con lo que le falta a la mesa para
 * completarlas. Para lo que falta cuentan los platos del pedido que se pidieron mientras regía
 * (como en el backend) y los que van en camino (que se están pidiendo ahora).
 * @param {PromocionDeHoy[]} promociones Las de hoy (GET /promociones/hoy).
 * @param {object} pedido
 * @param {Date} pedido.ahora
 * @param {Record<string, number>} pedido.cantidades Unidades de cada plato: las del pedido más
 *   las que van en camino.
 * @param {{ productoId: string, cantidad: string | number, creadoEn: string }[]} pedido.items
 *   Los platos del pedido, con la hora en que se pidieron.
 * @returns {Record<string, PromocionEnElMenu[]>} Por producto; solo los que tienen alguna.
 */
export function promocionesDelMenu(promociones, { ahora, cantidades, items }) {
  /** @type {Record<string, PromocionEnElMenu[]>} */
  const porProducto = {};
  for (const promocion of promociones) {
    if (!rigeEn(promocion, ahora)) continue;
    // Las del pedido que se pidieron cuando no regía no cuentan para ella.
    const queNoCuentan = items
      .filter((item) => item.productoId === promocion.productoId)
      .filter((item) => !rigeEn(promocion, item.creadoEn))
      .reduce((total, item) => total + Number(item.cantidad), 0);
    const unidades = (cantidades[promocion.productoId] ?? 0) - queNoCuentan;
    (porProducto[promocion.productoId] ??= []).push({
      id: promocion.id,
      nombre: promocion.nombre,
      etiqueta: etiquetaEnElMenu(promocion),
      falta: loQueFaltaParaLaPromocion(promocion, unidades),
    });
  }
  return porProducto;
}
