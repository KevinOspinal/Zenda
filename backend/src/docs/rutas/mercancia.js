// @ts-check
// Documentación de la mercancía: /proveedores, /compras, el kardex y el reporte de margen
// (SuperZenda), las mermas y los conteos del inventario (los dos tipos de negocio) y el informe
// en Excel.
import { esquemaParamsId } from '../../lib/esquemas.js';
import {
  esquemaCrearCompra,
  esquemaFiltrosCompras,
  esquemaPagarCompra,
} from '../../modules/compras/compras.schemas.js';
import {
  esquemaFiltrosKardex,
  esquemaParamsProducto,
  esquemaRegistrarConteo,
  esquemaRegistrarMerma,
} from '../../modules/inventario/inventario.schemas.js';
import {
  esquemaActualizarProveedor,
  esquemaCrearProveedor,
  esquemaFiltrosProveedores,
} from '../../modules/proveedores/proveedores.schemas.js';
import { TIPO_EXCEL } from '../../modules/menu/excelDeProductos.js';
import { esquemaRangoReporte } from '../../modules/reportes/reportes.schemas.js';
import { cuerpo, operacion, parametros, respuesta } from '../ayudantes.js';
import { ID, RANGO } from '../ejemplos.js';

const GERENCIA = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);
const CUENTAN_INVENTARIO = /** @type {const} */ ([...GERENCIA, 'supervisor']);

const PROVEEDOR = {
  id: ID.proveedor,
  tenantId: ID.negocio,
  nombre: 'Distribuidora El Trigal',
  nit: '900123456-7',
  contacto: 'Andrés Gómez',
  telefono: '+57 310 555 1234',
  plazoDias: 30,
  notas: 'Visita los martes',
  activo: true,
  creadoEn: '2026-11-27T12:00:00.000Z',
};

const COMPRA_EN_LISTA = {
  id: ID.compra,
  tenantId: ID.negocio,
  proveedorId: ID.proveedor,
  numeroFactura: 'FE-20931',
  total: '642000.00',
  formaPago: 'credito',
  saldo: '342000.00',
  notas: null,
  registradaPorId: ID.dueno,
  creadoEn: '2026-11-27T14:10:00.000Z',
  proveedor: { id: ID.proveedor, nombre: 'Distribuidora El Trigal' },
  productos: 2,
  venceEl: '2026-12-27',
  estado: 'por_pagar',
  diasParaVencer: 30,
};

const COMPRA_COMPLETA = {
  ...COMPRA_EN_LISTA,
  productos: undefined,
  proveedor: {
    id: ID.proveedor,
    nombre: 'Distribuidora El Trigal',
    nit: '900123456-7',
    plazoDias: 30,
  },
  registradaPor: { id: ID.dueno, nombre: 'Laura Restrepo' },
  items: [
    {
      id: ID.itemCompra,
      tenantId: ID.negocio,
      compraId: ID.compra,
      productoId: ID.arroz,
      cantidad: '100',
      costoUnitario: '4200.00',
      subtotal: '420000.00',
      producto: { nombre: 'Arroz Diana 500 g', unidad: 'unidad' },
    },
  ],
  pagos: [
    {
      id: ID.pagoProveedor,
      tenantId: ID.negocio,
      compraId: ID.compra,
      monto: '300000.00',
      metodo: 'transferencia',
      nota: 'Abono',
      registradoPorId: ID.dueno,
      creadoEn: '2026-12-05T15:00:00.000Z',
      registradoPor: { id: ID.dueno, nombre: 'Laura Restrepo' },
    },
  ],
};

const parametroId = (/** @type {string} */ descripcion, /** @type {string} */ ejemplo) =>
  parametros('path', esquemaParamsId, { id: { descripcion, ejemplo } });

export const documentacionMercancia = {
  // ───────────────────────────── Proveedores ─────────────────────────────
  '/proveedores': {
    get: operacion({
      etiqueta: 'Proveedores',
      resumen: 'Los proveedores y lo que se les debe',
      roles: [...GERENCIA],
      nicho: 'supermercado',
      modulo: 'inventario',
      descripcion: `
Los proveedores en orden alfabético. Cada uno trae lo que se le debe:

| Campo | Significado |
|---|---|
| \`porPagar\` | Suma de los saldos de sus compras a crédito |
| \`comprasPorPagar\` | Cuántas compras tiene con saldo |
| \`vencido\` | Lo que ya pasó de su fecha de pago |
| \`proximoVencimiento\` | La próxima fecha de pago que no ha vencido (AAAA-MM-DD) |`,
      parametros: parametros('query', esquemaFiltrosProveedores, {
        activo: { descripcion: '`true` solo los activos; `false` solo los desactivados.' },
      }),
      respuestas: {
        200: respuesta('Los proveedores.', [
          {
            ...PROVEEDOR,
            porPagar: '342000.00',
            comprasPorPagar: 1,
            vencido: '0.00',
            proximoVencimiento: '2026-12-27',
          },
        ]),
      },
      errores: ['400'],
    }),
    post: operacion({
      etiqueta: 'Proveedores',
      resumen: 'Crear un proveedor',
      roles: [...GERENCIA],
      nicho: 'supermercado',
      modulo: 'inventario',
      descripcion: `
El nombre es único en el negocio (409 \`PROVEEDOR_YA_EXISTE\`). \`plazoDias\` son los días de
crédito que da: una compra a crédito vence a los N días si no se escribe otra fecha.`,
      cuerpo: cuerpo(esquemaCrearProveedor, {
        ejemplo: { nombre: 'Distribuidora El Trigal', nit: '900123456-7', plazoDias: 30 },
        descripciones: {
          nombre: 'Como se le conoce en la tienda.',
          nit: 'Solo dígitos; el de verificación después de un guion.',
          contacto: 'El vendedor o la persona con quien se habla.',
          telefono: 'Dígitos y espacios, con + opcional.',
          plazoDias: 'Días de crédito (0 a 365). 0 = de contado.',
          notas: 'Cualquier dato útil: días de visita, pedido mínimo...',
        },
      }),
      respuestas: { 201: respuesta('Proveedor creado.', PROVEEDOR) },
      errores: ['400', '409'],
    }),
  },

  '/proveedores/{id}': {
    patch: operacion({
      etiqueta: 'Proveedores',
      resumen: 'Editar, activar o desactivar un proveedor',
      roles: [...GERENCIA],
      nicho: 'supermercado',
      modulo: 'inventario',
      descripcion: `
Un proveedor **no se borra** (sus compras lo nombran): se desactiva y deja de salir para
registrar compras. Cambiar el plazo no cambia el vencimiento de las compras ya registradas.`,
      parametros: parametroId('Id del proveedor.', ID.proveedor),
      cuerpo: cuerpo(esquemaActualizarProveedor, {
        ejemplo: { plazoDias: 45 },
        descripciones: {
          activo: 'false lo desactiva; true lo vuelve a activar.',
          plazoDias: 'Días de crédito (0 a 365).',
        },
      }),
      respuestas: { 200: respuesta('Proveedor actualizado.', { ...PROVEEDOR, plazoDias: 45 }) },
      errores: ['400', '404', '409'],
    }),
  },

  // ───────────────────────────── Compras ─────────────────────────────
  '/compras': {
    get: operacion({
      etiqueta: 'Compras',
      resumen: 'Las compras a proveedores',
      roles: [...GERENCIA],
      nicho: 'supermercado',
      modulo: 'inventario',
      descripcion: `
Las compras de la más reciente a la más antigua (máximo 200), sin sus productos (\`productos\`
dice cuántos son). \`estado\` es \`pagada\`, \`por_pagar\` o \`vencida\`, y \`diasParaVencer\`
cuántos días faltan para pagarla (negativo si ya venció; \`null\` si no debe nada).`,
      parametros: parametros('query', esquemaFiltrosCompras, {
        proveedorId: { descripcion: 'Solo las de un proveedor.', ejemplo: ID.proveedor },
        desde: { descripcion: 'Desde este día (AAAA-MM-DD, hora de Colombia).' },
        hasta: { descripcion: 'Hasta este día, incluido.' },
        porPagar: { descripcion: '`true` solo las que deben algo; `false` solo las pagadas.' },
      }),
      respuestas: { 200: respuesta('Las compras.', [COMPRA_EN_LISTA]) },
      errores: ['400'],
    }),
    post: operacion({
      etiqueta: 'Compras',
      resumen: 'Registrar la mercancía que llegó',
      roles: [...GERENCIA],
      nicho: 'supermercado',
      modulo: 'inventario',
      descripcion: `
Registra una compra a un proveedor activo. En una sola operación:

1. **Sube las existencias** de los productos que controlan inventario (queda en el kardex con el
   costo de la compra). Los que no lo controlan vienen en \`sinInventario\`.
2. **Deja al día el costo** de cada producto (el último costo). \`costosCambiados\` trae los que
   cambiaron, con su precio de venta, para revisar el margen. Una línea a $ 0 (una bonificación)
   no cambia el costo.
3. **De contado** queda pagada. **A crédito** queda por pagar y vence en \`venceEl\` o, si no
   se manda, a los días de plazo del proveedor.
4. Queda en la **auditoría**.

**Sin duplicados:** la app genera una \`claveIdempotencia\` por compra. Si el envío se repite,
responde **200** con la misma compra y \`repetida: true\`, sin volver a sumar nada.

El valor de cada línea es cantidad × costo, redondeado al centavo; el total es su suma y debe
ser mayor que $ 0 (422 \`COMPRA_SIN_VALOR\`). El costo es lo que se le paga al proveedor por
una unidad (el tratamiento del IVA de la compra está pendiente de validar con el contador).`,
      cuerpo: cuerpo(esquemaCrearCompra, {
        ejemplo: {
          claveIdempotencia: ID.claveCompra,
          proveedorId: ID.proveedor,
          numeroFactura: 'FE-20931',
          formaPago: 'credito',
          items: [
            { productoId: ID.arroz, cantidad: 100, costoUnitario: '4200' },
            { productoId: ID.gaseosa, cantidad: 48, costoUnitario: '4625' },
          ],
        },
        descripciones: {
          claveIdempotencia: 'UUID que genera la app por compra; se repite si reintenta.',
          numeroFactura: 'Número de la factura o la remisión del proveedor.',
          formaPago: '`contado` o `credito`.',
          venceEl: 'Solo a crédito (AAAA-MM-DD). Si no se manda: hoy + días de plazo.',
          items: 'Cada producto una sola vez (máximo 300).',
        },
      }),
      respuestas: {
        201: respuesta('Compra registrada.', {
          compra: COMPRA_COMPLETA,
          repetida: false,
          sinInventario: [],
          costosCambiados: [
            {
              productoId: ID.arroz,
              nombre: 'Arroz Diana 500 g',
              costoAnterior: '4000.00',
              costoNuevo: '4200.00',
              precio: '5200.00',
            },
          ],
        }),
        200: respuesta('La compra ya había llegado: la misma, con `repetida: true`.'),
      },
      errores: ['400', '404', '422'],
    }),
  },

  '/compras/por-pagar': {
    get: operacion({
      etiqueta: 'Compras',
      resumen: 'Cuentas por pagar a los proveedores',
      roles: [...GERENCIA],
      nicho: 'supermercado',
      modulo: 'inventario',
      descripcion: `
Las compras que deben algo, de la que vence primero a la última, con el total que se debe
(\`porPagar\`) y cuánto de eso ya venció (\`vencido\`).`,
      respuestas: {
        200: respuesta('Lo que se debe.', {
          porPagar: '342000.00',
          vencido: '0.00',
          compras: [COMPRA_EN_LISTA],
        }),
      },
    }),
  },

  '/compras/{id}': {
    get: operacion({
      etiqueta: 'Compras',
      resumen: 'Una compra con sus productos y pagos',
      roles: [...GERENCIA],
      nicho: 'supermercado',
      modulo: 'inventario',
      descripcion: 'La compra completa: el proveedor, cada producto con su costo y cada pago.',
      parametros: parametroId('Id de la compra.', ID.compra),
      respuestas: { 200: respuesta('La compra.', COMPRA_COMPLETA) },
      errores: ['400', '404'],
    }),
  },

  '/compras/{id}/pagos': {
    post: operacion({
      etiqueta: 'Compras',
      resumen: 'Pagarle o abonarle al proveedor',
      roles: [...GERENCIA],
      nicho: 'supermercado',
      modulo: 'inventario',
      descripcion: `
Registra un pago o un abono a una compra a crédito y baja su saldo. Queda en la **auditoría**.

- Una compra pagada no recibe más pagos (409 \`COMPRA_PAGADA\`).
- El pago no puede pasar del saldo (422 \`PAGO_MAYOR_AL_SALDO\`).
- Si se paga con el efectivo de una caja, regístrelo también como **egreso** de esa caja.`,
      parametros: parametroId('Id de la compra.', ID.compra),
      cuerpo: cuerpo(esquemaPagarCompra, {
        ejemplo: { monto: '300000', metodo: 'transferencia', nota: 'Abono' },
        descripciones: {
          monto: 'En pesos, mayor que cero y no más del saldo.',
          metodo: '`efectivo`, `tarjeta`, `transferencia` u `otro`.',
          nota: 'Por ejemplo, el número de la transferencia.',
        },
      }),
      respuestas: {
        201: respuesta('Pago registrado: la compra con su saldo nuevo.', COMPRA_COMPLETA),
      },
      errores: ['400', '404', '409', '422'],
    }),
  },

  // ───────────────────────────── Inventario ─────────────────────────────
  '/inventario/{productoId}/kardex': {
    get: operacion({
      etiqueta: 'Inventario',
      resumen: 'Kardex de un producto',
      roles: [...GERENCIA],
      modulo: 'inventario',
      descripcion: `
Cada entrada y salida del producto, de la más reciente a la más antigua (máximo 300): el
\`saldo\` que dejó, el costo de una unidad, quién la hizo y de dónde vino (\`pedidoId\` de una
venta, \`compra\` con su proveedor, \`causaMerma\` de una merma, \`motivo\` de un ajuste o un
conteo). Los movimientos de antes de SuperZenda no tienen saldo ni costo (\`null\`).

| Tipo | Cantidad |
|---|---|
| \`compra\` | Positiva: llegó mercancía |
| \`venta\` | Negativa: se cobró una venta |
| \`ajuste\` | Una corrección manual o la devolución de una venta anulada |
| \`merma\` | Negativa: vencido, dañado, consumo interno u otro |
| \`conteo\` | La diferencia entre lo contado y lo que decía el sistema |`,
      parametros: [
        ...parametros('path', esquemaParamsProducto, {
          productoId: { descripcion: 'Id del producto.', ejemplo: ID.arroz },
        }),
        ...parametros('query', esquemaFiltrosKardex, {
          desde: { descripcion: 'Desde este día (AAAA-MM-DD, hora de Colombia).' },
          hasta: { descripcion: 'Hasta este día, incluido.' },
        }),
      ],
      respuestas: {
        200: respuesta('El kardex.', {
          producto: {
            id: ID.arroz,
            nombre: 'Arroz Diana 500 g',
            unidad: 'unidad',
            controlaStock: true,
            stock: '97',
            costo: '4200.00',
            stockMinimo: '24',
          },
          movimientos: [
            {
              id: ID.movimiento,
              fecha: '2026-11-27T16:02:00.000Z',
              tipo: 'venta',
              cantidad: '-3',
              saldo: '97',
              costoUnitario: '4200.00',
              motivo: null,
              causaMerma: null,
              pedidoId: ID.pedido,
              usuario: { id: ID.cajero, nombre: 'Camilo Torres' },
              compra: null,
            },
            {
              id: 'a3b4c5d6-e7f8-4a9b-8c0d-1e2f3a4b5c6d',
              fecha: '2026-11-27T14:10:00.000Z',
              tipo: 'compra',
              cantidad: '100',
              saldo: '100',
              costoUnitario: '4200.00',
              motivo: null,
              causaMerma: null,
              pedidoId: null,
              usuario: { id: ID.dueno, nombre: 'Laura Restrepo' },
              compra: {
                id: ID.compra,
                numeroFactura: 'FE-20931',
                proveedor: { nombre: 'Distribuidora El Trigal' },
              },
            },
          ],
        }),
      },
      errores: ['400', '404'],
    }),
  },

  '/inventario/mermas': {
    post: operacion({
      etiqueta: 'Inventario',
      resumen: 'Registrar una merma',
      roles: [...CUENTAN_INVENTARIO],
      modulo: 'inventario',
      descripcion: `
Lo que se pierde de un producto: **vencido**, **dañado**, **consumo interno** u **otro** (con
nota obligatoria). Sale del inventario al costo del producto y queda en la **auditoría** con
su valor. El producto debe controlar inventario (422 \`PRODUCTO_SIN_INVENTARIO\`). En un
restaurante, por ejemplo, la botella que se rompió o la gaseosa del almuerzo del personal.`,
      cuerpo: cuerpo(esquemaRegistrarMerma, {
        ejemplo: { productoId: ID.arroz, cantidad: 2, causa: 'danado', nota: 'Bolsas rotas' },
        descripciones: {
          cantidad: 'Cuánto se pierde, positivo (máximo 3 decimales).',
          causa: '`vencido`, `danado`, `consumo_interno` u `otro`.',
          nota: 'Obligatoria si la causa es `otro`.',
        },
      }),
      respuestas: {
        201: respuesta('Merma registrada con el stock que quedó.', {
          productoId: ID.arroz,
          nombre: 'Arroz Diana 500 g',
          stock: '95',
        }),
      },
      errores: ['400', '404', '422'],
    }),
  },

  '/inventario/conteos': {
    post: operacion({
      etiqueta: 'Inventario',
      resumen: 'Registrar un conteo físico',
      roles: [...CUENTAN_INVENTARIO],
      modulo: 'inventario',
      descripcion: `
Lo que se contó de cada producto (por ejemplo, una góndola escaneada con el celular, o las
cervezas y gaseosas de un restaurante al cierre). Donde no
coincide con el sistema, se ajusta con un movimiento \`conteo\` por la diferencia; donde
coincide, no se mueve nada. Todo el conteo queda en un registro de la **auditoría**.

Todos los productos deben controlar inventario (422 \`PRODUCTO_SIN_INVENTARIO\` con sus
nombres). Mientras se ajusta, una venta del mismo producto espera: la diferencia es exacta.`,
      cuerpo: cuerpo(esquemaRegistrarConteo, {
        ejemplo: {
          nota: 'Góndola de granos',
          items: [
            { productoId: ID.arroz, contado: 93 },
            { productoId: ID.gaseosa, contado: 47 },
          ],
        },
        descripciones: {
          items: 'Cada producto una sola vez (máximo 500). `contado` es cero o más.',
          nota: 'Queda como motivo de los ajustes.',
        },
      }),
      respuestas: {
        201: respuesta('Conteo registrado.', {
          contados: 2,
          ajustados: 1,
          items: [
            {
              productoId: ID.arroz,
              nombre: 'Arroz Diana 500 g',
              antes: '95',
              contado: '93',
              diferencia: '-2',
            },
            {
              productoId: ID.gaseosa,
              nombre: 'Gaseosa personal 400 ml',
              antes: '47',
              contado: '47',
              diferencia: '0',
            },
          ],
        }),
      },
      errores: ['400', '404', '422'],
    }),
  },

  // ───────────────────────────── Margen ─────────────────────────────
  '/reportes/margen': {
    get: operacion({
      etiqueta: 'Reportes',
      resumen: 'Margen de ganancia del periodo',
      roles: [...GERENCIA],
      nicho: 'supermercado',
      modulo: 'reportes',
      descripcion: `
Cuánto se vendió, cuánto le costó al negocio y cuánto quedó, en total y por producto (del que
más ganancia dejó al que menos).

- La venta es **sin impuestos** (el impuesto es de la DIAN, no del negocio).
- El costo es el que tenía el producto **al venderse**.
- Lo vendido sin costo **no entra en el margen**: va en \`sinCosto\`, y el producto sale con
  \`incompleto: true\` (o con \`costo\` y \`margen\` en \`null\` si nunca tuvo costo).
- Si el costo de las compras trae IVA que el negocio puede descontar, este margen queda por
  debajo del real (pendiente de validar con el contador).

Una venta cuenta en el día en que se cobró, en hora de Colombia; solo los pedidos pagados. Lo
devuelto en el periodo resta su venta y su costo (si llegó dañado, la pérdida está en las mermas).`,
      parametros: parametros('query', esquemaRangoReporte, {
        desde: { descripcion: 'Primer día (AAAA-MM-DD). Sin fechas: hoy.', ejemplo: RANGO.desde },
        hasta: { descripcion: 'Último día, incluido. Máximo 366 días.', ejemplo: RANGO.hasta },
      }),
      respuestas: {
        200: respuesta('El margen.', {
          rango: RANGO,
          ventas: '1250000.00',
          ventasConCosto: '1180000.00',
          costo: '890000.00',
          margen: '290000.00',
          margenPorcentaje: '24.58',
          sinCosto: { productos: 1, ventas: '70000.00' },
          productos: [
            {
              productoId: ID.arroz,
              producto: 'Arroz Diana 500 g',
              categoria: 'Granos',
              cantidad: '120',
              ventas: '524369.75',
              costo: '504000.00',
              margen: '20369.75',
              margenPorcentaje: '3.88',
              incompleto: false,
            },
          ],
        }),
      },
      errores: ['400'],
    }),
  },

  // ───────────────────────────── Informe en Excel ─────────────────────────────
  '/reportes/excel': {
    get: operacion({
      etiqueta: 'Reportes',
      resumen: 'Descargar el informe del periodo en Excel',
      roles: [...GERENCIA],
      modulo: 'reportes_excel',
      descripcion: `
Un libro \`.xlsx\` listo para imprimir o mandarle al contador. Cada tipo de negocio tiene el
suyo.

**SuperZenda (supermercados)**, con siete hojas:

1. **Resumen**: ventas netas, número de ventas, ticket promedio, margen, devoluciones,
   anulaciones, mermas y diferencias de caja, y las ventas por categoría.
2. **Ventas por día**: brutas, devoluciones, netas, base, impuesto y ticket promedio.
3. **Productos**: del más vendido al menos vendido, con su clase ABC.
4. **Margen**: venta sin impuesto, costo y margen de cada producto.
5. **Cierres de caja**: el arqueo de cada turno que cerró en el periodo.
6. **Medios de pago**: lo cobrado con cada medio, por día.
7. **Devoluciones y mermas**: devoluciones, cambios, anulaciones y mermas, con quién las hizo
   y quién las autorizó.

**Zenda (restaurantes y cafeterías)**, con ocho o nueve hojas:

1. **Resumen**: ventas, pedidos, ticket promedio, propinas, anulaciones, mermas, retiros y
   gastos, y diferencias de caja, y las ventas por categoría del menú.
2. **Ventas por día**: pedidos, ventas, base, impuesto, propinas y ticket promedio.
3. **Platos y bebidas**: del más vendido al menos vendido, con su clase ABC.
4. **Opciones de los platos**: adiciones, término y lo que se quitó, con las veces que se
   pidieron.
5. **Meseros y propinas**: lo que vendió cada uno y sus propinas.
6. **Domicilios** (solo si el negocio tiene domicilios): las entregas de cada domiciliario.
7. **Cierres de caja**: el arqueo de cada turno que cerró en el periodo.
8. **Medios de pago**: lo cobrado con cada medio, por día (con las propinas).
9. **Anulaciones, mermas y gastos**: pedidos anulados, mermas, retiros y gastos de caja, con
   quién los hizo.

Las cifras son las mismas de los otros reportes (ventas netas: lo devuelto resta en el día en
que se devolvió; las propinas no son ventas). Los totales y el resumen son **fórmulas**: si se
corrige una cifra del detalle, el resto se recalcula. El archivo se llama
\`informe-AAAA-MM-DD-a-AAAA-MM-DD.xlsx\` (o \`informe-AAAA-MM-DD.xlsx\` si es de un solo día).`,
      parametros: parametros('query', esquemaRangoReporte, {
        desde: { descripcion: 'Primer día (AAAA-MM-DD). Sin fechas: hoy.', ejemplo: RANGO.desde },
        hasta: { descripcion: 'Último día, incluido. Máximo 366 días.', ejemplo: RANGO.hasta },
      }),
      respuestas: {
        200: {
          description: 'El libro de Excel.',
          content: { [TIPO_EXCEL]: { schema: { type: 'string', format: 'binary' } } },
        },
      },
      errores: ['400'],
    }),
  },
};
