// @ts-check
// Esquemas del registro de un negocio nuevo y de su configuración.
import { z } from 'zod';
import { CLAVES_MODULOS } from '../../config/modulos.js';
import { aDecimal } from '../../lib/dinero.js';
import {
  alMenosUnCampo,
  esquemaContrasenaNueva,
  esquemaMonto,
  esquemaTelefono,
  textoObligatorio,
} from '../../lib/esquemas.js';

/** Régimen de impuestos del negocio (ver src/config/impuestos.js). */
export const esquemaRegimen = z.enum(['responsable_inc', 'franquicia_iva', 'no_responsable']);
import { PROPINA_MAXIMA_SUGERIDA } from '../pedidos/propina.js';

/**
 * Formatos de las llaves Bre-B, según el Banco de la República. El negocio solo escribe la
 * suya; aquí se revisa que tenga la forma de alguna para evitar errores de digitación.
 */
const FORMATOS_LLAVE_BRE_B = Object.freeze({
  // 10 dígitos que empiezan en 3, sin el +57.
  celular: /^3\d{9}$/,
  // 00 y 8 dígitos; lo asigna el adquirente al comercio.
  codigoDeComercio: /^00\d{8}$/,
  // Cédula, NIT, cédula de extranjería o pasaporte: sin puntos ni guiones, con al menos un número.
  documento: /^(?=.*\d)[A-Za-z0-9]{5,18}$/,
  // La que empieza por @, por ejemplo @laindustria.
  alfanumerica: /^@[A-Za-z0-9._-]{1,40}$/,
});

/**
 * Deja la llave como la registran los bancos: sin espacios alrededor; los números, sin
 * espacios, puntos ni guiones ("300 123 4567" → "3001234567"); el correo, en minúsculas.
 * @param {unknown} valor
 */
function normalizarLlaveBreB(valor) {
  if (typeof valor !== 'string') return valor;
  const llave = valor.trim();
  const soloNumeros = llave.replace(/[\s.-]/g, '');
  if (/^\d+$/.test(soloNumeros)) return soloNumeros;
  if (llave.includes('@') && !llave.startsWith('@')) return llave.toLowerCase();
  return llave;
}

/** @param {string} llave */
function esLlaveBreBValida(llave) {
  if (Object.values(FORMATOS_LLAVE_BRE_B).some((formato) => formato.test(llave))) return true;
  return z.email().safeParse(llave).success;
}

/** Llave Bre-B del negocio. null la borra. */
export const esquemaLlaveBreB = z
  .preprocess(
    normalizarLlaveBreB,
    z
      .string()
      .max(100, 'máximo 100 caracteres')
      .refine(
        esLlaveBreBValida,
        'llave Bre-B inválida: usa un celular (3001234567), un correo, un documento sin puntos, ' +
          'una llave que empiece por @ o un código de comercio (00 y 8 dígitos)',
      ),
  )
  .nullable();

/**
 * Contenido del QR de cobro que el banco le dio al negocio. No es la imagen: es el texto que
 * lleva el código (en los QR de pago, hasta 512 caracteres). null lo borra.
 */
export const esquemaQrBreB = z
  .string()
  .trim()
  .min(10, 'el contenido del QR es muy corto')
  .max(512, 'máximo 512 caracteres')
  // Sin saltos de línea ni caracteres de control: un QR de pago es una sola línea de texto.
  .regex(/^[^\p{Cc}]+$/u, 'el contenido del QR tiene caracteres no válidos')
  .nullable();

/** POST /negocios/registro */
export const esquemaRegistroNegocio = z.object({
  negocio: z.object({
    nombre: textoObligatorio(120),
    // Solo dígitos, sin puntos ni dígito de verificación. Es el que se usará en el login.
    nit: z
      .string()
      .trim()
      .regex(/^\d{5,15}$/, 'debe tener solo dígitos, sin puntos ni dígito de verificación'),
    ciudad: z.string().trim().max(80).optional(),
    // Define qué impuesto se cobra (ver src/config/impuestos.js).
    regimenImpuesto: esquemaRegimen.default('responsable_inc'),
  }),
  // La cuenta de quien registra el negocio: queda como administrador de Zenda (el dueño lo
  // crea después desde Usuarios). Ver src/config/roles.js.
  cuenta: z.object({
    nombre: textoObligatorio(120),
    email: z.string().trim().toLowerCase().pipe(z.email('correo inválido')),
    contrasena: esquemaContrasenaNueva,
  }),
});

/** PATCH /negocios/actual: al menos un valor. */
export const esquemaConfiguracionNegocio = alMenosUnCampo(
  z
    .object({
      // Porcentaje de propina que se sugiere en mesa: de 0 (no sugerir) a 10 % (Ley 1935 de 2018).
      propinaSugerida: esquemaMonto.refine(
        (valor) => aDecimal(valor).lessThanOrEqualTo(PROPINA_MAXIMA_SUGERIDA),
        `no puede superar el ${PROPINA_MAXIMA_SUGERIDA} % (Ley 1935 de 2018)`,
      ),
      // Valor del domicilio que se propone en cada pedido a domicilio (editable en cada uno).
      valorDomicilio: esquemaMonto,
      // No responsable = no factura electrónicamente: sin impuestos y con recibo de venta.
      regimenImpuesto: esquemaRegimen,
      // Datos del recibo de venta. null los borra.
      direccion: z.string().trim().max(200, 'máximo 200 caracteres').nullable(),
      telefono: esquemaTelefono.nullable(),
      pieRecibo: z.string().trim().max(200, 'máximo 200 caracteres').nullable(),
      // Cobro por Bre-B: salen en la precuenta y en el cobro por transferencia.
      llaveBreB: esquemaLlaveBreB,
      qrBreB: esquemaQrBreB,
      // SuperZenda: cuántos dígitos usa el PLU en las etiquetas de la balanza (4 a 6).
      balanzaDigitosPlu: z
        .number('debe ser un número')
        .int('debe ser un número entero')
        .min(4, 'mínimo 4 dígitos')
        .max(6, 'máximo 6 dígitos'),
      // SuperZenda, puntos por compra: cada cuántos pesos pagados se gana 1 punto y cuánto vale
      // un punto al pagar con él. null apaga esa parte del programa.
      pesosPorPunto: esquemaMonto
        .refine((valor) => aDecimal(valor).greaterThan(0), 'debe ser mayor que cero')
        .nullable(),
      valorDelPunto: esquemaMonto
        .refine((valor) => aDecimal(valor).greaterThan(0), 'debe ser mayor que cero')
        .nullable(),
    })
    .partial(),
);

// ───────────────── Suscripción a Zenda (solo el administrador de Zenda) ─────────────────

/** Ciclo de pago del plan. */
const esquemaCicloPago = z.enum(['mensual', 'anual']);

/** Clave de un plan del catálogo ("restaurante"). Que exista se revisa en el servicio. */
export const esquemaClavePlan = z
  .string()
  .trim()
  .regex(/^[a-z0-9_]{2,40}$/, 'plan inválido');

/** Cuántas cajas puede tener un supermercado (SuperZenda), en un plan o en un negocio. */
export const esquemaMaxCajas = z
  .int('debe ser un número entero')
  .min(1, 'mínimo 1 caja')
  .max(100, 'máximo 100 cajas');

/** POST /negocios/actual/suscripcion/pagos: el negocio pagó un plan. */
export const esquemaPagoSuscripcion = z.object({
  plan: esquemaClavePlan,
  cicloPago: esquemaCicloPago,
  // Para la auditoría: cómo y cuánto pagó, por ejemplo "Nequi, $120.000".
  nota: z.string().trim().max(200, 'máximo 200 caracteres').optional(),
});

/**
 * PATCH /negocios/actual/suscripcion: corrige la suscripción y arma el plan personalizado del
 * negocio. Al menos un valor.
 */
export const esquemaAjusteSuscripcion = alMenosUnCampo(
  z
    .object({
      plan: esquemaClavePlan,
      // true: vuelve a la prueba (queda sin ciclo de pago). false: sale de la prueba sin
      // registrar un pago (necesita un ciclo).
      enPrueba: z.boolean(),
      cicloPago: esquemaCicloPago,
      // Último día pagado, en fecha de Colombia.
      venceEl: z.iso.date('use el formato AAAA-MM-DD'),
      suspendida: z.boolean(),
      // Los módulos que el negocio debe tener activos (los interruptores). Se guardan como
      // diferencia con su plan.
      modulos: z.array(z.enum(CLAVES_MODULOS, 'módulo inválido')).max(CLAVES_MODULOS.length * 2),
      // Límite propio de usuarios; null = el del plan.
      maxUsuarios: z
        .int('debe ser un número entero')
        .min(1, 'mínimo 1 usuario')
        .max(1000, 'máximo 1000 usuarios')
        .nullable(),
      // Límite propio de cajas de un supermercado (por ejemplo, una caja adicional que se cobra
      // aparte); null = el del plan.
      maxCajas: esquemaMaxCajas.nullable(),
      // Lo que paga por su ciclo si se acordó un precio distinto; null = el del plan.
      precioAcordado: esquemaMonto.nullable(),
    })
    .partial()
    .refine((datos) => !(datos.enPrueba === true && datos.cicloPago), {
      message: 'la prueba no tiene ciclo de pago',
      path: ['cicloPago'],
    }),
);
