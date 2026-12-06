// Las promociones en la caja: la misma cuenta del backend (si no coincide, el cobro responde
// TOTAL_CAMBIO), el formulario de la gerencia, los días y la hora feliz de los restaurantes, y
// cómo se ven en el menú del mesero.
import { describe, expect, it } from 'vitest';
import {
  describirDias,
  describirHorario,
  describirPromocion,
  descuentoDeLaPromocion,
  ejemploDeLaPromocion,
  etiquetaEnElMenu,
  formularioDePromocion,
  loQueFaltaParaLaPromocion,
  problemaDeLaPromocion,
  promocionParaApi,
  promocionesDelMenu,
  rigeEn,
  totalConPromociones,
} from '../../app/utils/promociones.js';

/** @param {object} datos */
const promocion = (datos) => ({
  id: 'p1',
  productoId: 'gaseosa',
  nombre: 'Promo',
  porcentaje: null,
  lleve: null,
  pague: null,
  cantidadMinima: null,
  precioPromocion: null,
  ...datos,
});

/** @param {string} id @param {string} productoId @param {string} precio @param {string} cantidad */
const linea = (id, productoId, precio, cantidad, unidad = 'unidad') => ({
  id,
  productoId,
  precio,
  cantidad,
  unidad,
});

describe('la cuenta de cada promoción (como el backend)', () => {
  it('descuento: el porcentaje, redondeado a pesos', () => {
    const veinte = promocion({ tipo: 'descuento', porcentaje: '20.00' });
    expect(
      descuentoDeLaPromocion(veinte, {
        precio: '3500',
        cantidad: '3',
        unidad: 'unidad',
      }).toString(),
    ).toBe('2100');
    // 15 % de 3333 = 499,95 → 500.
    const quince = promocion({ tipo: 'descuento', porcentaje: '15.00' });
    expect(
      descuentoDeLaPromocion(quince, {
        precio: '3333',
        cantidad: '1',
        unidad: 'unidad',
      }).toString(),
    ).toBe('500');
  });

  it('lleve 3 pague 2: una gratis por cada 3, y solo por unidades', () => {
    const tresPorDos = promocion({ tipo: 'lleve_pague', lleve: 3, pague: 2 });
    const datos = { precio: '3500', unidad: 'unidad' };
    expect(descuentoDeLaPromocion(tresPorDos, { ...datos, cantidad: '2' }).toString()).toBe('0');
    expect(descuentoDeLaPromocion(tresPorDos, { ...datos, cantidad: '7' }).toString()).toBe('7000');
    expect(
      descuentoDeLaPromocion(tresPorDos, {
        precio: '3500',
        cantidad: '3',
        unidad: 'kilogramo',
      }).toString(),
    ).toBe('0');
  });

  it('precio por cantidad: desde la mínima, cada unidad (o kilo) al precio de la promoción', () => {
    const porKilos = promocion({
      tipo: 'precio_por_cantidad',
      cantidadMinima: '2',
      precioPromocion: '3000.00',
    });
    const datos = { precio: '3600', unidad: 'kilogramo' };
    expect(descuentoDeLaPromocion(porKilos, { ...datos, cantidad: '1.999' }).toString()).toBe('0');
    // (3600 − 3000) × 2,345 = 1407.
    expect(descuentoDeLaPromocion(porKilos, { ...datos, cantidad: '2.345' }).toString()).toBe(
      '1407',
    );
  });
});

describe('el total de la venta con promociones', () => {
  it('gana la que más descuenta y se cuenta toda la cantidad del producto', () => {
    const promociones = [
      promocion({ id: 'diez', nombre: '10 %', tipo: 'descuento', porcentaje: '10.00' }),
      promocion({ id: 'tres', nombre: '3x2', tipo: 'lleve_pague', lleve: 3, pague: 2 }),
    ];
    const lineas = [
      linea('a', 'gaseosa', '3500', '2'),
      linea('b', 'pan', '500', '4'),
      linea('c', 'gaseosa', '3500', '1'),
    ];
    const { total, ahorro, descuentos } = totalConPromociones(lineas, promociones);
    // 3 gaseosas: 3x2 descuenta 3500 (el 10 % solo 1050).
    expect(ahorro.toString()).toBe('3500');
    expect(total.toString()).toBe('9000');
    // El descuento se reparte en orden: la primera línea vale 7000 y se lleva todo.
    expect(descuentos.get('a')?.descuento.toString()).toBe('3500');
    expect(descuentos.get('a')?.promocion.id).toBe('tres');
    expect(descuentos.has('c')).toBe(false);
    expect(descuentos.has('b')).toBe(false);
  });

  it('el descuento pasa a la siguiente línea si no cabe en una', () => {
    const promociones = [
      promocion({ tipo: 'precio_por_cantidad', cantidadMinima: '2', precioPromocion: '1000.00' }),
    ];
    const lineas = [linea('a', 'gaseosa', '3000', '1'), linea('b', 'gaseosa', '3000', '2')];
    const { total, descuentos } = totalConPromociones(lineas, promociones);
    // 3 × (3000 − 1000) = 6000: 3000 en la primera, 3000 en la segunda.
    expect(descuentos.get('a')?.descuento.toString()).toBe('3000');
    expect(descuentos.get('b')?.descuento.toString()).toBe('3000');
    expect(total.toString()).toBe('3000');
  });

  it('sin promociones, el total es el de siempre', () => {
    const { total, ahorro } = totalConPromociones(
      [linea('a', 'tomate', '3990', '1.250', 'kilogramo')],
      [],
    );
    expect(total.toFixed(2)).toBe('4987.50');
    expect(ahorro.toString()).toBe('0');
  });
});

describe('cómo se lee una promoción', () => {
  it('cada tipo con sus datos', () => {
    expect(describirPromocion(promocion({ tipo: 'descuento', porcentaje: '12.50' }))).toBe(
      '12,5 % menos',
    );
    expect(describirPromocion(promocion({ tipo: 'lleve_pague', lleve: 3, pague: 2 }))).toBe(
      'Lleve 3 pague 2',
    );
    const porKilos = promocion({
      tipo: 'precio_por_cantidad',
      cantidadMinima: '2',
      precioPromocion: '3000.00',
    });
    expect(describirPromocion(porKilos, 'kilogramo')).toMatch(/^Desde 2\s+kg, a \$\s3\.000 \/ kg$/);
  });
});

describe('el formulario de la gerencia', () => {
  const gaseosa = { id: 'gaseosa', nombre: 'Gaseosa', precio: '3500.00', unidad: 'unidad' };
  const tomate = { id: 'tomate', nombre: 'Tomate', precio: '3600.00', unidad: 'kilogramo' };

  it('pide producto, nombre y los datos de su tipo', () => {
    const vacio = formularioDePromocion();
    expect(problemaDeLaPromocion(vacio)).toBe('Elige el producto de la promoción');
    const conProducto = { ...vacio, producto: gaseosa, nombre: 'Gaseosa 20 %' };
    expect(problemaDeLaPromocion(conProducto)).toMatch(/entre 1 % y 99 %/);
    expect(problemaDeLaPromocion({ ...conProducto, porcentaje: '20' })).toBe('');
    expect(
      problemaDeLaPromocion({ ...conProducto, tipo: 'lleve_pague', lleve: '2', pague: '2' }),
    ).toBe('Lleve tiene que ser más que pague');
    expect(
      problemaDeLaPromocion({ ...conProducto, producto: tomate, tipo: 'lleve_pague' }),
    ).toMatch(/solo para productos que se venden por unidad/);
    expect(
      problemaDeLaPromocion({
        ...conProducto,
        tipo: 'precio_por_cantidad',
        cantidadMinima: '3',
        precioPromocion: '3500',
      }),
    ).toMatch(/tiene que ser menor/);
    expect(
      problemaDeLaPromocion({
        ...conProducto,
        porcentaje: '20',
        desde: '2026-12-10',
        hasta: '2026-12-01',
      }),
    ).toBe('La fecha final no puede ser antes de la inicial');
  });

  it('manda al API solo los datos de su tipo', () => {
    const formulario = {
      ...formularioDePromocion(),
      producto: gaseosa,
      nombre: ' Gaseosa 3x2 ',
      tipo: /** @type {const} */ ('lleve_pague'),
      porcentaje: '20',
    };
    expect(promocionParaApi(formulario)).toEqual({
      productoId: 'gaseosa',
      nombre: 'Gaseosa 3x2',
      tipo: 'lleve_pague',
      lleve: 3,
      pague: 2,
      desde: null,
      hasta: null,
      diasSemana: [],
      horaDesde: null,
      horaHasta: null,
      activa: true,
    });
  });

  it('el ejemplo muestra lo que paga el cliente con lo justo para que aplique', () => {
    const ejemplo = ejemploDeLaPromocion({
      ...formularioDePromocion(),
      producto: gaseosa,
      nombre: 'x',
      tipo: 'lleve_pague',
    });
    expect(ejemplo?.cantidad).toBe('3');
    expect(ejemplo?.sinPromocion.toString()).toBe('10500');
    expect(ejemplo?.conPromocion.toString()).toBe('7000');
  });

  it('una promoción guardada vuelve al formulario como texto', () => {
    const guardada = {
      producto: tomate,
      nombre: 'Tomate por kilos',
      tipo: 'precio_por_cantidad',
      cantidadMinima: '2.000',
      precioPromocion: '3000.00',
      desde: '2026-12-01',
      hasta: null,
      activa: false,
    };
    const formulario = formularioDePromocion(guardada);
    expect(formulario.cantidadMinima).toBe('2');
    expect(formulario.precioPromocion).toBe('3000');
    expect(formulario.hasta).toBe('');
    expect(formulario.activa).toBe(false);
  });
});

describe('días y hora feliz (restaurantes)', () => {
  const cerveza = { id: 'cerveza', nombre: 'Cerveza', precio: '8000.00', unidad: 'unidad' };
  const base = () => ({
    ...formularioDePromocion(null, { restaurante: true }),
    producto: cerveza,
    nombre: 'Cerveza 2x1',
    tipo: /** @type {const} */ ('lleve_pague'),
  });

  it('en un restaurante, una nueva de lleve y pague arranca en 2x1', () => {
    const formulario = base();
    expect([formulario.lleve, formulario.pague]).toEqual(['2', '1']);
    expect(formulario.diasSemana).toEqual([]);
    expect(problemaDeLaPromocion(formulario)).toBe('');
  });

  it('la franja va completa y no empieza y termina a la misma hora', () => {
    expect(problemaDeLaPromocion({ ...base(), horaDesde: '17:00' })).toMatch(/inicio y la de fin/);
    expect(problemaDeLaPromocion({ ...base(), horaHasta: '19:00' })).toMatch(/inicio y la de fin/);
    expect(problemaDeLaPromocion({ ...base(), horaDesde: '17:00', horaHasta: '17:00' })).toMatch(
      /misma hora/,
    );
    // Puede pasar la medianoche.
    expect(problemaDeLaPromocion({ ...base(), horaDesde: '22:00', horaHasta: '02:00' })).toBe('');
  });

  it('manda los días en orden y los siete como ninguno (todos)', () => {
    const conDias = promocionParaApi({
      ...base(),
      diasSemana: [6, 5],
      horaDesde: '17:00',
      horaHasta: '19:00',
    });
    expect(conDias).toMatchObject({ diasSemana: [5, 6], horaDesde: '17:00', horaHasta: '19:00' });
    const todos = promocionParaApi({ ...base(), diasSemana: [0, 1, 2, 3, 4, 5, 6] });
    expect(todos.diasSemana).toEqual([]);
  });

  it('una guardada vuelve al formulario con sus días y su franja', () => {
    const formulario = formularioDePromocion({
      producto: cerveza,
      nombre: 'Hora feliz',
      tipo: 'descuento',
      porcentaje: '30.00',
      diasSemana: [5],
      horaDesde: '17:00',
      horaHasta: '19:00',
      activa: true,
    });
    expect(formulario).toMatchObject({ diasSemana: [5], horaDesde: '17:00', horaHasta: '19:00' });
  });

  it('se lee cuándo rige', () => {
    expect(describirDias([])).toBe('');
    expect(describirDias([0, 1, 2, 3, 4, 5, 6])).toBe('');
    expect(describirDias([5])).toBe('Viernes');
    expect(describirDias([6, 5])).toBe('Viernes y sábado');
    expect(describirDias([1, 2, 3, 4])).toBe('De lunes a jueves');
    expect(describirDias([1, 3, 5])).toBe('Lunes, miércoles y viernes');
    // El domingo va al final de la semana.
    expect(describirDias([0, 6])).toBe('Sábado y domingo');

    const sinEspacios = (/** @type {string} */ texto) => texto.replace(/\s/g, ' ');
    expect(describirHorario({ diasSemana: [] })).toBe('');
    expect(describirHorario({ diasSemana: [5, 6] })).toBe('Viernes y sábado');
    expect(
      sinEspacios(describirHorario({ diasSemana: [5], horaDesde: '17:00', horaHasta: '19:00' })),
    ).toBe('Viernes, de 5:00 p. m. a 7:00 p. m.');
    expect(sinEspacios(describirHorario({ horaDesde: '22:00', horaHasta: '02:00' }))).toBe(
      'Todos los días, de 10:00 p. m. a 2:00 a. m.',
    );
  });
});

describe('en el menú del mesero (restaurantes)', () => {
  /** Un momento en hora de Colombia (UTC−5). */
  const enColombia = (/** @type {string} */ fechaHora) => new Date(`${fechaHora}:00-05:00`);
  const sinEspacios = (/** @type {string} */ texto) => texto.replace(/\s/g, ' ');

  it('rige con las mismas reglas del backend: fechas, días y franja en hora de Colombia', () => {
    const horaFeliz = { diasSemana: [5], horaDesde: '17:00', horaHasta: '19:00' };
    // El viernes 4 de diciembre de 2026: incluye la hora de inicio y no la de fin.
    expect(rigeEn(horaFeliz, enColombia('2026-12-04T16:59'))).toBe(false);
    expect(rigeEn(horaFeliz, enColombia('2026-12-04T17:00'))).toBe(true);
    expect(rigeEn(horaFeliz, enColombia('2026-12-04T19:00'))).toBe(false);
    expect(rigeEn(horaFeliz, enColombia('2026-12-05T17:30'))).toBe(false);

    // Una franja que pasa la medianoche es del día en que empieza.
    const viernesEnLaNoche = { diasSemana: [5], horaDesde: '22:00', horaHasta: '02:00' };
    expect(rigeEn(viernesEnLaNoche, enColombia('2026-12-05T01:00'))).toBe(true);
    expect(rigeEn(viernesEnLaNoche, enColombia('2026-12-04T01:00'))).toBe(false);

    // Las fechas, en hora de Colombia (el 30 a las 11:30 p. m. ya es 1 de diciembre en UTC).
    const diciembre = { desde: '2026-12-01', hasta: '2026-12-31' };
    expect(rigeEn(diciembre, enColombia('2026-11-30T23:30'))).toBe(false);
    expect(rigeEn(diciembre, enColombia('2026-12-31T23:30'))).toBe(true);
    // Sin horario, rige siempre.
    expect(rigeEn({}, '2026-12-04T12:00:00.000Z')).toBe(true);
  });

  it('se lee corto en la tarjeta del plato, con hasta qué hora rige', () => {
    expect(etiquetaEnElMenu(promocion({ tipo: 'lleve_pague', lleve: 2, pague: 1 }))).toBe('2x1');
    expect(
      sinEspacios(
        etiquetaEnElMenu(promocion({ tipo: 'descuento', porcentaje: '20.00', horaHasta: '19:00' })),
      ),
    ).toBe('20 % menos hasta 7:00 p. m.');
    expect(
      sinEspacios(
        etiquetaEnElMenu(
          promocion({
            tipo: 'precio_por_cantidad',
            cantidadMinima: '2',
            precioPromocion: '18000.00',
          }),
        ),
      ),
    ).toBe('2 o más a $ 18.000 c/u');
  });

  it('dice lo que le falta a la mesa para completar la promoción', () => {
    const dosPorUno = promocion({ tipo: 'lleve_pague', lleve: 2, pague: 1 });
    const tresPorDos = promocion({ tipo: 'lleve_pague', lleve: 3, pague: 2 });
    const seisPorTres = promocion({ tipo: 'lleve_pague', lleve: 6, pague: 3 });
    const porCantidad = promocion({
      tipo: 'precio_por_cantidad',
      cantidadMinima: '3',
      precioPromocion: '18000.00',
    });

    expect(loQueFaltaParaLaPromocion(dosPorUno, 0)).toBe('');
    expect(loQueFaltaParaLaPromocion(dosPorUno, 1)).toBe('Con 1 más, 1 sale gratis');
    expect(loQueFaltaParaLaPromocion(dosPorUno, 2)).toBe('');
    expect(loQueFaltaParaLaPromocion(dosPorUno, 3)).toBe('Con 1 más, 1 sale gratis');
    expect(loQueFaltaParaLaPromocion(tresPorDos, 1)).toBe('Con 2 más, 1 sale gratis');
    expect(loQueFaltaParaLaPromocion(seisPorTres, 4)).toBe('Con 2 más, 3 salen gratis');
    expect(sinEspacios(loQueFaltaParaLaPromocion(porCantidad, 1))).toBe(
      'Con 2 más, quedan a $ 18.000 c/u',
    );
    expect(loQueFaltaParaLaPromocion(porCantidad, 3)).toBe('');
    // El porcentaje no depende de cuántas se piden.
    expect(loQueFaltaParaLaPromocion(promocion({ tipo: 'descuento', porcentaje: '20' }), 1)).toBe(
      '',
    );
  });

  it('las de ahora en cada plato: lo pedido antes de la hora feliz no cuenta para ella', () => {
    const cervezaDosPorUno = promocion({
      id: 'p1',
      productoId: 'cerveza',
      nombre: 'Cerveza 2x1',
      tipo: 'lleve_pague',
      lleve: 2,
      pague: 1,
      diasSemana: [5],
      horaDesde: '17:00',
      horaHasta: '19:00',
    });
    const yaPaso = promocion({
      id: 'p2',
      productoId: 'hamburguesa',
      nombre: 'Almuerzo',
      tipo: 'descuento',
      porcentaje: '10',
      horaDesde: '12:00',
      horaHasta: '15:00',
    });
    // El viernes a las 6:00 p. m.: una cerveza pedida a las 4:30 (antes de la franja) y otra a
    // las 5:30; ahora se está pidiendo una tercera.
    const ahora = enColombia('2026-12-04T18:00');
    const items = [
      {
        productoId: 'cerveza',
        cantidad: '1',
        creadoEn: enColombia('2026-12-04T16:30').toISOString(),
      },
      {
        productoId: 'cerveza',
        cantidad: '1',
        creadoEn: enColombia('2026-12-04T17:30').toISOString(),
      },
    ];

    const sinLaTercera = promocionesDelMenu([cervezaDosPorUno, yaPaso], {
      ahora,
      cantidades: { cerveza: 2 },
      items,
    });
    const conLaTercera = promocionesDelMenu([cervezaDosPorUno, yaPaso], {
      ahora,
      cantidades: { cerveza: 3 },
      items,
    });

    // La del almuerzo ya pasó: no aparece.
    expect(Object.keys(sinLaTercera)).toEqual(['cerveza']);
    expect(sinLaTercera.cerveza?.[0]).toMatchObject({ id: 'p1', nombre: 'Cerveza 2x1' });
    expect(sinEspacios(sinLaTercera.cerveza?.[0]?.etiqueta ?? '')).toBe('2x1 hasta 7:00 p. m.');
    // Solo cuenta la de las 5:30: le falta una.
    expect(sinLaTercera.cerveza?.[0]?.falta).toBe('Con 1 más, 1 sale gratis');
    // Con la tercera (que va en camino), el 2x1 ya está completo.
    expect(conLaTercera.cerveza?.[0]?.falta).toBe('');
  });
});
