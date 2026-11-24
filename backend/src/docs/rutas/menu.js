// @ts-check
// Documentación de /menu, /categorias y /productos.
import { esquemaParamsId } from '../../lib/esquemas.js';
import {
  esquemaActualizarCategoria,
  esquemaActualizarProducto,
  esquemaBusquedaProductos,
  esquemaCrearCategoria,
  esquemaCrearProducto,
  esquemaFiltrosProductos,
  esquemaModoImportacion,
  esquemaParamsCodigo,
  esquemaPreciosEnBloque,
  MAXIMO_TECLAS_RAPIDAS,
} from '../../modules/menu/menu.schemas.js';
import { TIPO_EXCEL } from '../../modules/menu/excelDeProductos.js';
import { TODOS, cuerpo, operacion, parametros, respuesta } from '../ayudantes.js';
import { ID, PRODUCTO_HAMBURGUESA } from '../ejemplos.js';

const EDITAN_MENU = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);

const CATEGORIA = { id: ID.categoria, tenantId: ID.negocio, nombre: 'Hamburguesas', orden: 0 };

const parametroId = (/** @type {string} */ que) =>
  parametros('path', esquemaParamsId, {
    id: { descripcion: `Id de ${que}.`, ejemplo: ID.categoria },
  });

const DESCRIPCIONES_PRODUCTO = {
  categoriaId: 'Categoría a la que pertenece. Debe ser de tu negocio.',
  nombre: 'Nombre como aparece en el menú.',
  descripcion: 'Ingredientes o detalle, por ejemplo "Pollo apanado y tocineta".',
  precio:
    'Precio final en pesos, **con el impuesto incluido** (lo que paga el cliente). Sin puntos de miles: `12000`, no `"12.000"`. Máximo 2 decimales.',
  tipoImpuesto:
    'Impuesto del producto. Un restaurante independiente usa `impoconsumo` (INC 8 %); una franquicia, `iva` (19 %); `exento` para alimentos sin preparación que no causan impuesto.',
  controlaStock:
    '`true` si el producto descuenta inventario al venderse (por ejemplo, bebidas embotelladas).',
  activo: '`false` lo oculta del menú sin borrarlo. Así las ventas pasadas no se afectan.',
  gruposOpciones:
    'Ids de los grupos de opciones que se eligen al pedirlo (término, adiciones...), en el orden en que se muestran. Se envía la lista completa: reemplaza la anterior. Ver `/grupos-opciones`.',
  codigos:
    'SuperZenda. Códigos de barras con los que se escanea (hasta 10). Un código no puede ser de dos productos del negocio (409 `CODIGO_EN_USO`). Se envía la lista completa: reemplaza la anterior.',
  plu: 'SuperZenda. Código de la balanza (1 a 6 dígitos) para los productos que se pesan. Se guarda sin ceros a la izquierda. Único en el negocio (409 `PLU_EN_USO`).',
  unidad:
    'Cómo se vende: `unidad`, o a granel por `kilogramo`, `gramo`, `libra` o `litro` (el precio es el de una unidad de medida).',
  marca: 'Marca del fabricante. Ayuda a buscar.',
  costo:
    'Lo que le cuesta al negocio una unidad, para el margen. **Solo lo ven** el administrador de Zenda, el dueño y el administrador; a los demás roles no se les envía.',
  stockMinimo:
    'Existencias mínimas: por debajo, el producto sale en `GET /productos/buscar?porAgotarse=true`.',
  teclaRapida:
    'SuperZenda. `true` lo pone en las teclas rápidas de la caja (`GET /productos/teclas-rapidas`): para lo que no tiene código de barras, como el pan o la bolsa.',
};

/** Un producto de SuperZenda, como lo ve el dueño (con su costo). */
const PRODUCTO_ARROZ = {
  id: ID.hamburguesa,
  tenantId: ID.negocio,
  categoriaId: ID.categoria,
  nombre: 'Arroz blanco 1 kg',
  descripcion: null,
  precio: '5600',
  tipoImpuesto: 'exento',
  controlaStock: true,
  stock: '80',
  activo: true,
  plu: null,
  unidad: 'unidad',
  marca: 'Diana',
  costo: '4300',
  stockMinimo: '20',
  teclaRapida: false,
  gruposOpciones: [],
  codigos: ['7700000000017'],
};

/** Un producto a granel (se pesa) leído de la etiqueta de la balanza. */
const PRODUCTO_TOMATE_DE_ETIQUETA = {
  ...PRODUCTO_ARROZ,
  nombre: 'Tomate chonto',
  precio: '4800',
  stock: '32.5',
  plu: '2',
  unidad: 'kilogramo',
  marca: null,
  costo: '3300',
  stockMinimo: '5',
  codigos: [],
  cantidadEtiqueta: '1.250',
};

/** Cuerpo de un archivo de Excel. */
const ARCHIVO_EXCEL = {
  required: true,
  content: { [TIPO_EXCEL]: { schema: { type: 'string', format: 'binary' } } },
};

export const documentacionMenu = {
  '/menu': {
    get: operacion({
      etiqueta: 'Menú',
      resumen: 'Menú para tomar pedidos',
      roles: TODOS,
      descripcion: `
Las categorías en el orden del menú, cada una con sus **productos activos**.
Es lo que ve el mesero al tomar un pedido.

Cada producto trae sus **grupos de opciones** (\`grupos\`) con solo las opciones activas. Un
grupo con \`minimo\` 1 o más es obligatorio (por ejemplo, el término): al agregar el producto
al pedido hay que enviar sus opciones en \`opciones\`. \`precioExtra\` suma al precio del plato.

💡 De aquí se sacan los \`id\` de los productos para crear pedidos. Cada \`id\` está
**encima del nombre** del producto, dentro de las mismas llaves \`{ }\`.`,
      respuestas: {
        200: respuesta('Menú agrupado por categoría.', [
          {
            ...CATEGORIA,
            productos: [
              {
                id: ID.hamburguesa,
                nombre: 'IND Classic Artesanal',
                descripcion: 'Carne artesanal, queso y vegetales',
                precio: '12000',
                grupos: [
                  {
                    id: ID.grupoTermino,
                    nombre: 'Término de la carne',
                    minimo: 1,
                    maximo: 1,
                    opciones: [{ id: ID.opcionTresCuartos, nombre: '3/4', precioExtra: '0' }],
                  },
                  {
                    id: ID.grupoAdiciones,
                    nombre: 'Adiciones',
                    minimo: 0,
                    maximo: null,
                    opciones: [{ id: ID.opcionQueso, nombre: 'Queso', precioExtra: '3000' }],
                  },
                ],
              },
            ],
          },
        ]),
      },
    }),
  },

  '/categorias': {
    get: operacion({
      etiqueta: 'Menú',
      resumen: 'Listar categorías',
      roles: TODOS,
      descripcion: 'Todas las categorías del negocio, ordenadas por `orden` y luego por nombre.',
      respuestas: { 200: respuesta('Lista de categorías.', [CATEGORIA]) },
    }),
    post: operacion({
      etiqueta: 'Menú',
      resumen: 'Crear una categoría',
      roles: [...EDITAN_MENU],
      descripcion: 'Crea una categoría del menú, por ejemplo "Postres".',
      cuerpo: cuerpo(esquemaCrearCategoria, {
        ejemplo: { nombre: 'Postres', orden: 8 },
        descripciones: {
          nombre: 'Nombre de la categoría.',
          orden: 'Posición en el menú: 0 aparece primero. Si no se envía, es 0.',
        },
      }),
      respuestas: {
        201: respuesta('Categoría creada.', { ...CATEGORIA, nombre: 'Postres', orden: 8 }),
      },
      errores: ['400'],
    }),
  },

  '/categorias/{id}': {
    patch: operacion({
      etiqueta: 'Menú',
      resumen: 'Editar una categoría',
      roles: [...EDITAN_MENU],
      descripcion: 'Cambia el nombre o el orden. Envía solo los campos que quieres cambiar.',
      parametros: parametroId('la categoría'),
      cuerpo: cuerpo(esquemaActualizarCategoria, {
        ejemplo: { orden: 2 },
        descripciones: { nombre: 'Nombre nuevo.', orden: 'Posición nueva en el menú.' },
      }),
      respuestas: { 200: respuesta('Categoría actualizada.', { ...CATEGORIA, orden: 2 }) },
      errores: ['400', '404'],
    }),
    delete: operacion({
      etiqueta: 'Menú',
      resumen: 'Eliminar una categoría vacía',
      roles: [...EDITAN_MENU],
      descripcion: `
Solo se puede eliminar si **no tiene productos**. Si tiene, responde 409 \`EN_USO\`:
mueve o desactiva primero sus productos.`,
      parametros: parametroId('la categoría'),
      respuestas: { 204: respuesta('Categoría eliminada. Sin contenido.') },
      errores: ['400', '404', '409'],
    }),
  },

  '/productos': {
    get: operacion({
      etiqueta: 'Menú',
      resumen: 'Listar productos',
      roles: TODOS,
      descripcion: `
Todos los productos, **incluidos los inactivos**, ordenados por nombre.
Para ver solo lo que se puede vender, usa \`?activo=true\` o el endpoint \`/menu\`.`,
      parametros: parametros('query', esquemaFiltrosProductos, {
        categoriaId: {
          descripcion: 'Solo los productos de esta categoría.',
          ejemplo: ID.categoria,
        },
        activo: { descripcion: '`true` solo activos; `false` solo inactivos.', ejemplo: 'true' },
      }),
      respuestas: { 200: respuesta('Lista de productos.', [PRODUCTO_HAMBURGUESA]) },
      errores: ['400'],
    }),
    post: operacion({
      etiqueta: 'Menú',
      resumen: 'Crear un producto',
      roles: [...EDITAN_MENU],
      descripcion: `
Agrega un producto al menú.

**Reglas**
- La categoría debe ser de tu negocio.
- El impuesto debe ser compatible con el régimen del negocio: un restaurante responsable
  del INC no puede cobrar IVA en ningún producto (son excluyentes). Si no, responde 422.
- El stock no se envía aquí: se registra con \`POST /inventario/movimientos\`.`,
      cuerpo: cuerpo(esquemaCrearProducto, {
        ejemplo: {
          categoriaId: ID.categoria,
          nombre: 'IND Rustik Artesanal',
          descripcion: 'Queso apanado, tocineta',
          precio: 22000,
          tipoImpuesto: 'impoconsumo',
        },
        descripciones: DESCRIPCIONES_PRODUCTO,
      }),
      respuestas: {
        201: respuesta('Producto creado.', {
          ...PRODUCTO_HAMBURGUESA,
          nombre: 'IND Rustik Artesanal',
          descripcion: 'Queso apanado, tocineta',
          precio: '22000',
        }),
      },
      errores: ['400', '404', '422'],
    }),
  },

  '/productos/buscar': {
    get: operacion({
      etiqueta: 'Menú',
      resumen: 'Buscar productos por páginas',
      roles: TODOS,
      descripcion: `
Para catálogos grandes (SuperZenda): busca por **palabras del nombre o la marca** (sin
importar tildes ni mayúsculas: "frijol" encuentra "Fríjol"), por **código de barras** exacto o
por **PLU**. Devuelve una página, ordenada por nombre, y cuántos hay en total.`,
      parametros: parametros('query', esquemaBusquedaProductos, {
        texto: { descripcion: 'Palabras, un código de barras o un PLU.', ejemplo: 'arroz 1 kg' },
        categoriaId: { descripcion: 'Solo los de esta categoría.', ejemplo: ID.categoria },
        activo: { descripcion: '`true` solo activos; `false` solo inactivos.' },
        porAgotarse: {
          descripcion: '`true`: los que controlan inventario y están en su mínimo o por debajo.',
        },
        pagina: { descripcion: 'Desde 1.', ejemplo: 1 },
        porPagina: { descripcion: 'De 1 a 100 (50 por defecto).', ejemplo: 50 },
      }),
      respuestas: {
        200: respuesta('Una página de productos.', {
          productos: [PRODUCTO_ARROZ],
          total: 1,
          pagina: 1,
          porPagina: 50,
          paginas: 1,
        }),
      },
      errores: ['400'],
    }),
  },

  '/productos/codigo/{codigo}': {
    get: operacion({
      etiqueta: 'Menú',
      resumen: 'Buscar un producto por su código de barras, su etiqueta de balanza o su PLU',
      roles: TODOS,
      descripcion: `
Lo que usa la caja al escanear. Busca, en este orden:

1. El **código de barras** exacto.
2. Una **etiqueta de la balanza**: un EAN-13 que empieza por 2 con el PLU del producto y el peso
   en gramos (\`2X PPPPP GGGGG C\` con un PLU de 5 dígitos; cuántos usa lo configura el negocio
   en \`balanzaDigitosPlu\`). Si el producto se vende por peso, la respuesta trae
   \`cantidadEtiqueta\`: lo que pesó, en su unidad (1.250 kg).
3. Un **PLU** escrito a mano (de 1 a 6 dígitos, sin importar los ceros a la izquierda).

Si ninguno lo tiene, responde 404 \`PRODUCTO_NO_ENCONTRADO\`.`,
      parametros: parametros('path', esquemaParamsCodigo, {
        codigo: {
          descripcion: 'Código de barras, etiqueta de la balanza o PLU.',
          ejemplo: '7700000000017',
        },
      }),
      respuestas: {
        200: {
          description: 'El producto (con `cantidadEtiqueta` si era una etiqueta de la balanza).',
          content: {
            'application/json': {
              examples: {
                codigo: { summary: 'Código de barras', value: PRODUCTO_ARROZ },
                etiqueta: {
                  summary: 'Etiqueta de la balanza (2000002012504)',
                  value: PRODUCTO_TOMATE_DE_ETIQUETA,
                },
              },
            },
          },
        },
      },
      errores: ['400', '404'],
    }),
  },

  '/productos/teclas-rapidas': {
    get: operacion({
      etiqueta: 'Menú',
      resumen: 'Las teclas rápidas de la caja',
      roles: TODOS,
      descripcion: `
Los productos activos marcados con \`teclaRapida\` (lo que no tiene código de barras, como el
pan o la bolsa), por categoría y nombre, hasta ${MAXIMO_TECLAS_RAPIDAS}. La caja los muestra
como botones para venderlos con un toque.`,
      respuestas: { 200: respuesta('Los productos de las teclas rápidas.', [PRODUCTO_ARROZ]) },
    }),
  },

  '/productos/exportar': {
    get: operacion({
      etiqueta: 'Menú',
      resumen: 'Descargar el catálogo en Excel',
      roles: [...EDITAN_MENU],
      descripcion: `
Todos los productos (también los inactivos) en un archivo \`.xlsx\` con las columnas
Códigos de barras, PLU, Nombre, Categoría, Marca, Unidad, Costo, Precio, Controla inventario,
Existencias, Mínimo y Activo. Se puede editar y volver a subir con \`POST /productos/importar\`.`,
      respuestas: {
        200: {
          description: 'El archivo de Excel.',
          content: { [TIPO_EXCEL]: { schema: { type: 'string', format: 'binary' } } },
        },
      },
    }),
  },

  '/productos/importar': {
    post: operacion({
      etiqueta: 'Menú',
      resumen: 'Importar productos desde Excel',
      roles: [...EDITAN_MENU],
      descripcion: `
El cuerpo es el archivo \`.xlsx\` tal cual (máximo 5 MB y 10.000 productos). Se hace en dos
pasos con el mismo archivo:

1. \`?modo=revisar\`: dice cuántos productos se crean, cuántos se actualizan y qué filas tienen
   errores, **sin guardar nada**.
2. \`?modo=aplicar\`: guarda. Las filas con errores se saltan.

**Cómo se lee**
- Los títulos van en la primera fila. Se aceptan los de \`GET /productos/exportar\` y otros
  comunes ("Código", "Precio de venta", "Stock"...). Basta con "Nombre" o "Códigos de barras".
- Un producto que ya existe se reconoce por su código de barras, su PLU o su nombre exacto.
  Una celda vacía deja el dato como estaba; los códigos del archivo se **agregan**.
- Uno nuevo necesita nombre, categoría y precio. Las categorías que no existen se crean.
- Las **existencias** solo se cargan en los productos nuevos (como una compra). En los que ya
  existen se cambian desde Inventario.
- Los precios aceptan "5600", "5.600" o "$ 5.600".

Queda un registro en la auditoría con cada precio que cambió.`,
      parametros: parametros('query', esquemaModoImportacion, {
        modo: { descripcion: '`revisar` (por defecto) o `aplicar`.', ejemplo: 'revisar' },
      }),
      cuerpo: ARCHIVO_EXCEL,
      respuestas: {
        200: respuesta('Lo que se hizo (o se haría) con cada fila.', {
          modo: 'revisar',
          filas: 3,
          nuevos: 1,
          actualizados: 1,
          sinCambios: 0,
          conErrores: 1,
          categoriasNuevas: ['Fruver'],
          existenciasIgnoradas: 0,
          columnasIgnoradas: [],
          errores: [{ fila: 4, mensaje: 'Precio: debe ser mayor que cero' }],
          cambios: [
            { fila: 2, nombre: 'Banano', accion: 'nuevo', campos: [] },
            { fila: 3, nombre: 'Arroz blanco 1 kg', accion: 'actualizado', campos: ['precio'] },
          ],
        }),
      },
      errores: ['400', '413', '422'],
    }),
  },

  '/productos/precios-en-bloque': {
    post: operacion({
      etiqueta: 'Menú',
      resumen: 'Cambiar precios en bloque',
      roles: [...EDITAN_MENU],
      descripcion: `
Sube o baja el precio de muchos productos a la vez: los de una categoría (\`categoriaId\`),
los elegidos (\`productoIds\`) o todos (sin ninguno de los dos).

- \`forma: "porcentaje"\`: \`cambio: 10\` sube 10 %; \`-5\` baja 5 % (de -90 a 500).
- \`forma: "valor"\`: pesos que se suman (\`500\`) o se restan (\`-200\`).
- \`redondeo\`: el precio nuevo se redondea al múltiplo más cercano de 1, 50, 100, 500 o 1.000.
- Con \`aplicar: false\` (por defecto) solo muestra cómo quedarían. Con \`true\`, guarda y deja en
  la auditoría cada precio anterior y el nuevo.

Si algún precio quedaría en $0 o menos, no cambia ninguno (422 \`PRECIO_INVALIDO\`).`,
      cuerpo: cuerpo(esquemaPreciosEnBloque, {
        ejemplo: { categoriaId: ID.categoria, forma: 'porcentaje', cambio: 5, redondeo: 100 },
        descripciones: {
          categoriaId: 'Solo los productos de esta categoría.',
          productoIds: 'Solo estos productos (hasta 5.000).',
          forma: '`porcentaje` o `valor` en pesos.',
          cambio: 'Cuánto sube (positivo) o baja (negativo).',
          redondeo: 'Múltiplo de pesos al que se redondea el precio nuevo.',
          aplicar: '`false`: solo revisar. `true`: guardar.',
        },
      }),
      respuestas: {
        200: respuesta('Los precios que cambian (hasta 500 en la respuesta).', {
          aplicado: false,
          revisados: 12,
          cambiados: 1,
          cambios: [
            {
              id: ID.hamburguesa,
              nombre: 'Arroz blanco 1 kg',
              precioAnterior: '5600.00',
              precioNuevo: '5900.00',
            },
          ],
        }),
      },
      errores: ['400', '404', '422'],
    }),
  },

  '/productos/{id}': {
    get: operacion({
      etiqueta: 'Menú',
      resumen: 'Ver un producto',
      roles: TODOS,
      descripcion: 'Detalle de un producto, incluido su stock actual.',
      parametros: parametros('path', esquemaParamsId, {
        id: { descripcion: 'Id del producto.', ejemplo: ID.hamburguesa },
      }),
      respuestas: { 200: respuesta('El producto.', PRODUCTO_HAMBURGUESA) },
      errores: ['400', '404'],
    }),
    patch: operacion({
      etiqueta: 'Menú',
      resumen: 'Editar un producto o cambiar su precio',
      roles: [...EDITAN_MENU],
      descripcion: `
Envía solo los campos que quieres cambiar.

- **Cambio de precio:** queda registrado en la **auditoría** con el precio anterior, el nuevo
  y quién lo cambió. Los pedidos ya tomados conservan el precio con que se vendieron.
- **Desactivar:** envía \`{ "activo": false }\`. Los productos no se borran para no afectar
  las ventas pasadas.
- El stock no se edita aquí: usa \`POST /inventario/movimientos\`.`,
      parametros: parametros('path', esquemaParamsId, {
        id: { descripcion: 'Id del producto.', ejemplo: ID.hamburguesa },
      }),
      cuerpo: cuerpo(esquemaActualizarProducto, {
        ejemplos: {
          precio: { summary: 'Cambiar el precio', value: { precio: 13000 } },
          desactivar: { summary: 'Sacar del menú (agotado)', value: { activo: false } },
        },
        descripciones: DESCRIPCIONES_PRODUCTO,
      }),
      respuestas: {
        200: respuesta('Producto actualizado.', { ...PRODUCTO_HAMBURGUESA, precio: '13000' }),
      },
      errores: ['400', '404', '422'],
    }),
  },
};
