// @ts-check
// Cálculo de las promociones en un pedido de restaurante (Zenda), sin base de datos.
//
// En un restaurante el pedido crece por rondas: el descuento se calcula con todo el pedido cada
// vez que cambian sus platos (así un 2x1 vale aunque la segunda cerveza llegue en otra ronda).
// - Una promoción le aplica a un plato si regía cuando se pidió: sus fechas, su día de la
//   semana y su franja horaria (la hora feliz), en hora de Colombia.
// - descuento: un porcentaje menos sobre lo que vale cada plato, con sus adiciones.
// - lleve_pague: de cada N unidades, N − M salen gratis, y las gratis son las más baratas (las
//   que tienen menos adiciones), completas.
// - precio_por_cantidad: desde cierta cantidad, cada plato vale el precio de la promoción; sus
//   adiciones se cobran aparte.
// A cada producto le aplica la promoción que más le descuenta (no se suman). Los descuentos van
// en pesos enteros y nunca pasan de lo que vale cada plato.
import { Decimal, aDecimal, sumar } from '../../lib/dinero.js';

/** @typedef {import('../../lib/dinero.js').ValorNumerico} ValorNumerico */

/**
 * Una promoción como la guarda la base (las fechas y las horas, como Date de Prisma).
 * @typedef {object} PromocionDelRestaurante
 * @property {string} id
 * @property {string} productoId
 * @property {'descuento' | 'lleve_pague' | 'precio_por_cantidad'} tipo
 * @property {ValorNumerico | null} [porcentaje]
 * @property {number | null} [lleve]
 * @property {number | null} [pague]
 * @property {ValorNumerico | null} [cantidadMinima]
 * @property {ValorNumerico | null} [precioPromocion]
 * @property {Date | null} desde Día (a las 00:00 UTC).
 * @property {Date | null} hasta
 * @property {number[]} diasSemana 0 = domingo ... 6 = sábado. Vacío: todos.
 * @property {Date | null} horaDesde Hora del día (1970-01-01, en UTC).
 * @property {Date | null} horaHasta
 */

/**
 * Un plato (un ítem) del pedido.
 * @typedef {object} PlatoDelPedido
 * @property {string} id
 * @property {string} productoId
 * @property {ValorNumerico} cantidad
 * @property {ValorNumerico} precioUnitario Con las adiciones.
 * @property {ValorNumerico} precioDelPlato Sin las adiciones (el del menú).
 * @property {Date} creadoEn Cuándo se pidió.
 */

/** Colombia está en UTC−5 todo el año. */
const DESFASE_COLOMBIA_MS = 5 * 60 * 60 * 1000;

/** @param {Decimal} valor */
const aPesos = (valor) => valor.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

/**
 * El día, el día de la semana y el minuto del día de un momento, en hora de Colombia.
 * @param {Date} momento
 */
export function momentoEnColombia(momento) {
  const pared = new Date(momento.getTime() - DESFASE_COLOMBIA_MS);
  return {
    dia: pared.toISOString().slice(0, 10),
    diaSemana: pared.getUTCDay(),
    minuto: pared.getUTCHours() * 60 + pared.getUTCMinutes(),
  };
}

/** @param {Date} hora */
const minutoDelDia = (hora) => hora.getUTCHours() * 60 + hora.getUTCMinutes();

/**
 * Indica si una promoción regía en un momento: sus fechas, su día de la semana y su franja.
 * Una franja que pasa la medianoche (de 10:00 p. m. a 2:00 a. m.) es del día en que empieza: lo
 * pedido el sábado a la 1:00 a. m. cuenta como del viernes.
 * @param {Pick<PromocionDelRestaurante, 'desde' | 'hasta' | 'diasSemana' | 'horaDesde' | 'horaHasta'>} promocion
 * @param {Date} momento
 */
export function rigeEn(promocion, momento) {
  const { dia, diaSemana, minuto } = momentoEnColombia(momento);
  if (promocion.desde && dia < promocion.desde.toISOString().slice(0, 10)) return false;
  if (promocion.hasta && dia > promocion.hasta.toISOString().slice(0, 10)) return false;

  let diaDeLaFranja = diaSemana;
  if (promocion.horaDesde && promocion.horaHasta) {
    const desde = minutoDelDia(promocion.horaDesde);
    const hasta = minutoDelDia(promocion.horaHasta);
    const pasaLaMedianoche = desde > hasta;
    const dentro = pasaLaMedianoche
      ? minuto >= desde || minuto < hasta
      : minuto >= desde && minuto < hasta;
    if (!dentro) return false;
    if (pasaLaMedianoche && minuto < hasta) diaDeLaFranja = (diaSemana + 6) % 7;
  }
  return !promocion.diasSemana.length || promocion.diasSemana.includes(diaDeLaFranja);
}

/**
 * Lo que descuenta una promoción a cada plato (los que regían cuando se pidieron).
 * @param {PromocionDelRestaurante} promocion
 * @param {PlatoDelPedido[]} platos Todos del producto de la promoción.
 * @returns {Map<string, Decimal>} El descuento de cada plato que tiene.
 */
export function descuentosDeLaPromocion(promocion, platos) {
  /** @type {Map<string, Decimal>} */
  const descuentos = new Map();
  const sumarA = (/** @type {string} */ id, /** @type {Decimal} */ valor) =>
    descuentos.set(id, (descuentos.get(id) ?? new Decimal(0)).plus(valor));
  const valorDe = (/** @type {PlatoDelPedido} */ plato) =>
    aDecimal(plato.precioUnitario).times(plato.cantidad);

  if (promocion.tipo === 'descuento' && promocion.porcentaje) {
    for (const plato of platos) {
      sumarA(plato.id, aPesos(valorDe(plato).times(promocion.porcentaje).dividedBy(100)));
    }
  }
  if (promocion.tipo === 'lleve_pague' && promocion.lleve && promocion.pague) {
    // Cada unidad por aparte, de la más barata a la más cara (a igual precio, la primera pedida).
    const unidades = platos
      .flatMap((plato) =>
        Array.from({ length: aDecimal(plato.cantidad).floor().toNumber() }, () => plato),
      )
      .sort(
        (a, b) =>
          aDecimal(a.precioUnitario).comparedTo(b.precioUnitario) ||
          a.creadoEn.getTime() - b.creadoEn.getTime(),
      );
    const gratis =
      Math.floor(unidades.length / promocion.lleve) * (promocion.lleve - promocion.pague);
    for (const plato of unidades.slice(0, gratis)) sumarA(plato.id, aDecimal(plato.precioUnitario));
  }
  if (
    promocion.tipo === 'precio_por_cantidad' &&
    promocion.cantidadMinima &&
    promocion.precioPromocion
  ) {
    const cuantos = sumar(platos.map((plato) => plato.cantidad));
    if (cuantos.greaterThanOrEqualTo(promocion.cantidadMinima)) {
      for (const plato of platos) {
        const rebaja = aDecimal(plato.precioDelPlato).minus(promocion.precioPromocion);
        if (rebaja.greaterThan(0)) sumarA(plato.id, aPesos(rebaja.times(plato.cantidad)));
      }
    }
  }

  // Nunca más de lo que vale cada plato.
  for (const plato of platos) {
    const descuento = descuentos.get(plato.id);
    if (descuento) descuentos.set(plato.id, Decimal.min(descuento, aPesos(valorDe(plato))));
  }
  return descuentos;
}

/**
 * Los descuentos de todo el pedido: a cada producto, la promoción que más le descuenta entre las
 * que regían cuando se pidieron sus platos.
 * @param {PromocionDelRestaurante[]} promociones Las activas de los productos del pedido.
 * @param {PlatoDelPedido[]} platos
 * @returns {Map<string, { descuento: Decimal, promocionId: string }>} Por plato, solo los que
 *   tienen descuento.
 */
export function descuentosDelPedido(promociones, platos) {
  /** @type {Map<string, { descuento: Decimal, promocionId: string }>} */
  const resultado = new Map();
  for (const productoId of new Set(platos.map((plato) => plato.productoId))) {
    const suyos = platos.filter((plato) => plato.productoId === productoId);
    /** @type {{ promocion: PromocionDelRestaurante, descuentos: Map<string, Decimal>, total: Decimal } | null} */
    let mejor = null;
    for (const promocion of promociones.filter((p) => p.productoId === productoId)) {
      const queRegian = suyos.filter((plato) => rigeEn(promocion, plato.creadoEn));
      if (!queRegian.length) continue;
      const descuentos = descuentosDeLaPromocion(promocion, queRegian);
      const total = sumar([...descuentos.values()]);
      if (total.greaterThan(0) && (!mejor || total.greaterThan(mejor.total))) {
        mejor = { promocion, descuentos, total };
      }
    }
    if (!mejor) continue;
    for (const [id, descuento] of mejor.descuentos) {
      if (descuento.greaterThan(0))
        resultado.set(id, { descuento, promocionId: mejor.promocion.id });
    }
  }
  return resultado;
}
