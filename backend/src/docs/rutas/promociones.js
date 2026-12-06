// @ts-check
// Documentación de las promociones: /promociones (crear, cambiar, borrar y las de hoy para la
// caja rápida de SuperZenda). En los restaurantes también tienen días y hora feliz.
import { esquemaParamsId } from '../../lib/esquemas.js';
import { esquemaPromocion } from '../../modules/promociones/promociones.schemas.js';
import { cuerpo, operacion, parametros, respuesta } from '../ayudantes.js';
import { ID } from '../ejemplos.js';

const GERENCIA = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);
const SUPERVISAN = /** @type {const} */ ([...GERENCIA, 'supervisor']);
const EN_LA_CAJA = /** @type {const} */ ([...SUPERVISAN, 'cajero']);

const PARA_LA_CAJA = {
  id: ID.pedido,
  productoId: ID.gaseosa,
  nombre: 'Gaseosa 3×2',
  tipo: 'lleve_pague',
  porcentaje: null,
  lleve: 3,
  pague: 2,
  cantidadMinima: null,
  precioPromocion: null,
};
const PROMOCION = {
  ...PARA_LA_CAJA,
  desde: '2026-12-01',
  hasta: '2026-12-31',
  diasSemana: [],
  horaDesde: null,
  horaHasta: null,
  activa: true,
  estado: 'vigente',
  producto: { id: ID.gaseosa, nombre: 'Gaseosa cola 1.5 L', precio: '4100.00', unidad: 'unidad' },
};
const COMO_SE_CALCULA = `
Tipos: \`descuento\` (\`porcentaje\` menos), \`lleve_pague\` (de cada \`lleve\` unidades se pagan
\`pague\`; solo productos por unidad) y \`precio_por_cantidad\` (desde \`cantidadMinima\`, cada
unidad vale \`precioPromocion\`). Los descuentos se redondean a pesos. Si a un producto le aplican
varias, se usa la que más descuenta (no se suman). Con fechas (\`desde\`, \`hasta\`, hora de
Colombia, incluidas) rige solo esos días.

**En un restaurante** también puede tener días de la semana (\`diasSemana\`: 0 = domingo ...
6 = sábado; vacío: todos) y franja horaria (\`horaDesde\` y \`horaHasta\`, HH:MM: la hora feliz;
incluye la de inicio y no la de fin, y puede pasar la medianoche). Le aplica a cada plato si
regía cuando se pidió, y el pedido se recalcula completo cada vez que cambian sus platos (un 2x1
vale entre rondas): en \`lleve_pague\` salen gratis las unidades más baratas; \`descuento\` aplica
también a las adiciones y en \`precio_por_cantidad\` las adiciones se cobran aparte. En SuperZenda
los días y la franja responden 403 \`NO_DISPONIBLE_EN_ESTE_NEGOCIO\`.`;

const parametroId = parametros('path', esquemaParamsId, {
  id: { descripcion: 'Id de la promoción.', ejemplo: ID.pedido },
});
const cuerpoPromocion = cuerpo(esquemaPromocion, {
  ejemplo: {
    productoId: ID.gaseosa,
    nombre: 'Gaseosa 3×2',
    tipo: 'lleve_pague',
    lleve: 3,
    pague: 2,
    desde: '2026-12-01',
    hasta: '2026-12-31',
  },
});

export const documentacionPromociones = {
  '/promociones': {
    get: operacion({
      etiqueta: 'Promociones',
      resumen: 'Todas las promociones',
      roles: [...SUPERVISAN],
      modulo: 'promociones',
      descripcion: `
De la más reciente a la más antigua, con su producto y su \`estado\` de hoy: \`vigente\`,
\`programada\` (aún no empieza), \`vencida\` o \`pausada\`.${COMO_SE_CALCULA}`,
      respuestas: { 200: respuesta('Las promociones.', [PROMOCION]) },
      errores: [],
    }),
    post: operacion({
      etiqueta: 'Promociones',
      resumen: 'Crear una promoción',
      roles: [...GERENCIA],
      modulo: 'promociones',
      descripcion: `Crea una promoción de un producto. Queda en la auditoría.${COMO_SE_CALCULA}`,
      cuerpo: cuerpoPromocion,
      respuestas: { 201: respuesta('Promoción creada.', PROMOCION) },
      errores: ['400', '404'],
    }),
  },

  '/promociones/hoy': {
    get: operacion({
      etiqueta: 'Promociones',
      resumen: 'Las promociones de hoy (para la caja)',
      roles: [...EN_LA_CAJA],
      nicho: 'supermercado',
      modulo: 'promociones',
      descripcion: `
Las activas que rigen hoy, con lo necesario para mostrar el total en la caja. Al cobrar
(POST /ventas) el API las aplica de nuevo: si el total no coincide responde 409 \`TOTAL_CAMBIO\`.`,
      respuestas: { 200: respuesta('Las promociones de hoy.', [PARA_LA_CAJA]) },
      errores: [],
    }),
  },

  '/promociones/{id}': {
    put: operacion({
      etiqueta: 'Promociones',
      resumen: 'Cambiar una promoción',
      roles: [...GERENCIA],
      modulo: 'promociones',
      descripcion: `
Se manda completa (con \`activa: false\` se pausa). Las ventas que ya la usaron no cambian.`,
      parametros: parametroId,
      cuerpo: cuerpoPromocion,
      respuestas: { 200: respuesta('Promoción cambiada.', PROMOCION) },
      errores: ['400', '404'],
    }),
    delete: operacion({
      etiqueta: 'Promociones',
      resumen: 'Borrar una promoción',
      roles: [...GERENCIA],
      modulo: 'promociones',
      descripcion: 'Las ventas que la usaron conservan su descuento. Queda en la auditoría.',
      parametros: parametroId,
      respuestas: { 204: respuesta('Promoción borrada.') },
      errores: ['400', '404'],
    }),
  },
};
