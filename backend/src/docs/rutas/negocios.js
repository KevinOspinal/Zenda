// @ts-check
// Documentación de /negocios.
import {
  esquemaAjusteSuscripcion,
  esquemaConfiguracionNegocio,
  esquemaPagoSuscripcion,
  esquemaRegistroNegocio,
} from '../../modules/negocios/negocios.schemas.js';
import { TODOS, cuerpo, operacion, respuesta } from '../ayudantes.js';
import { ID, TOKEN_EJEMPLO } from '../ejemplos.js';

const ID_NEGOCIO_NUEVO = 'f0e1d2c3-b4a5-4697-8879-6a5b4c3d2e1f';

/** Un negocio sin ajustes: tiene exactamente lo de su plan. */
const SIN_AJUSTES = {
  modulosAgregados: [],
  modulosQuitados: [],
  maxUsuarios: null,
  maxCajas: null,
  precioAcordado: null,
};

/** Suscripción de un negocio con el plan Restaurante mensual, al día. */
export const SUSCRIPCION_AL_DIA = {
  plan: 'restaurante',
  nombrePlan: 'Restaurante',
  enPrueba: false,
  cicloPago: 'mensual',
  precio: '120000',
  venceEl: '2026-12-19',
  graciaHasta: '2026-12-22',
  diasRestantes: 29,
  suspendidaAMano: false,
  estado: 'al_dia',
  ajustes: SIN_AJUSTES,
};

/** Lo que puede usar un negocio con el plan Restaurante sin ajustes. */
export const PLAN_RESTAURANTE = {
  modulos: ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes'],
  maxUsuarios: 10,
  maxCajas: null,
};

/** Qué significa cada campo de `suscripcion`, para las descripciones. */
export const EXPLICACION_SUSCRIPCION = `
**Suscripción a Zenda** (\`suscripcion\`): la maneja solo el administrador de Zenda. La app
muestra los avisos con estos datos.
- \`plan\`: clave del plan del catálogo (\`esencial\`, \`restaurante\`, \`pro\` u otro; ver
  \`GET /planes\`). \`nombrePlan\`: cómo se llama.
- \`enPrueba\`: está en el primer mes gratis, probando su plan (aún no ha pagado).
- \`cicloPago\`: \`mensual\` o \`anual\`; \`null\` en la prueba. \`precio\`: lo que paga por
  su ciclo (en la prueba, el del mes).
- \`venceEl\`: último día pagado (fecha de Colombia). \`diasRestantes\`: 0 si vence hoy,
  negativo si ya venció.
- \`graciaHasta\`: último día en que funciona sin pagar (3 días después de \`venceEl\`).
- \`estado\`: \`prueba\`, \`al_dia\`, \`por_vencer\` (faltan 7 días o menos), \`vencida\`
  (en los días de gracia: todo funciona) o \`suspendida\` (nadie del negocio puede ingresar,
  salvo el administrador de Zenda). \`suspendidaAMano\`: Zenda la suspendió aunque la fecha no
  haya vencido.
- \`ajustes\`: en qué se diferencia este negocio de su plan (su plan personalizado):
  \`modulosAgregados\`, \`modulosQuitados\`, \`maxUsuarios\`, \`maxCajas\` y \`precioAcordado\`
  (\`null\` = los del plan).

**Lo que puede usar** (fuera de \`suscripcion\`): \`modulos\` son los módulos que tiene
activos (los de su plan, más los agregados, menos los quitados; ver \`GET /planes\`) y
\`maxUsuarios\` cuántos usuarios puede tener (\`null\` = ilimitados). En SuperZenda,
\`maxCajas\` cuántas cajas activas puede tener (\`null\` = ilimitadas; en Zenda no aplica). La
app muestra u oculta pantallas con ellos.`;

/** El negocio del demo, como lo entregan GET y PATCH /negocios/actual. */
const NEGOCIO_ACTUAL = {
  id: ID.negocio,
  nombre: 'La Industria',
  nit: '900111222',
  ciudad: 'Cali',
  regimenImpuesto: 'responsable_inc',
  tipoNegocio: 'restaurante',
  propinaSugerida: '10',
  valorDomicilio: '3000',
  direccion: 'Carrera 2 # 98-22',
  telefono: '3123334444',
  pieRecibo: '¡Gracias por tu compra!',
  llaveBreB: '@laindustria',
  // Contenido del QR que el banco le dio al negocio (no la imagen).
  qrBreB: '00020101021126...6304A1B2',
  // SuperZenda: dígitos del PLU en las etiquetas de la balanza.
  balanzaDigitosPlu: 5,
  // Calculado: los no responsables de IVA ni del impuesto al consumo no facturan electrónicamente.
  facturaElectronica: true,
  suscripcion: SUSCRIPCION_AL_DIA,
  ...PLAN_RESTAURANTE,
};

export const documentacionNegocios = {
  '/negocios/registro': {
    post: operacion({
      etiqueta: 'Negocios',
      resumen: 'Registrar un negocio nuevo',
      roles: null,
      descripcion: `
Crea un restaurante o cafetería con la **cuenta de quien lo registra**, en una sola
operación, y entrega su **sesión iniciada** para que empiece a configurarlo: menú, mesas y
empleados. Quien registra es el equipo de Zenda, así que la cuenta queda como **administrador
de Zenda**; el dueño del restaurante se crea después con \`POST /usuarios\`.

**Reglas**
- El **NIT** es único en todo el sistema (si ya existe, 409 \`NIT_YA_REGISTRADO\`). Es el
  que usarán todos los empleados para iniciar sesión.
- El **régimen de impuesto** define qué cobra el negocio: \`responsable_inc\` (INC 8 %,
  restaurantes independientes, por defecto), \`franquicia_iva\` (IVA 19 %) o
  \`no_responsable\` (sin impuesto al consumo). ⚠️ Confírmalo con un contador.
- Límite: **5 registros por hora** desde una misma IP (si no, 429).
- El registro está **abierto en desarrollo y cerrado en producción** (403
  \`REGISTRO_DESHABILITADO\`). Se controla con la variable \`REGISTRO_HABILITADO\`.
- El negocio empieza sugiriendo una **propina del 10 %**; el dueño la cambia con
  \`PATCH /negocios/actual\`.
- Empieza con **1 mes de prueba gratis** del plan **Restaurante**
  (\`suscripcion.enPrueba\`: \`true\`). El administrador de Zenda le puede cambiar el plan
  que prueba con \`PATCH /negocios/actual/suscripcion\`.`,
      cuerpo: cuerpo(esquemaRegistroNegocio, {
        ejemplo: {
          negocio: {
            nombre: 'Café La Esquina',
            nit: '901234567',
            ciudad: 'Medellín',
            regimenImpuesto: 'responsable_inc',
          },
          cuenta: {
            nombre: 'Kevin Acevedo',
            email: 'kevin@zenda.test',
            contrasena: 'Zenda2026',
          },
        },
        descripciones: {
          'negocio.nombre': 'Nombre comercial del negocio.',
          'negocio.nit': 'Solo dígitos, sin puntos ni dígito de verificación.',
          'negocio.ciudad': 'Ciudad donde opera. Opcional.',
          'negocio.regimenImpuesto':
            '`responsable_inc` (por defecto), `franquicia_iva` o `no_responsable`.',
          'cuenta.nombre': 'Nombre completo de quien registra el negocio.',
          'cuenta.email': 'Correo con el que iniciará sesión en este negocio.',
          'cuenta.contrasena': 'Mínimo 8 caracteres, con al menos una letra y un número.',
        },
      }),
      respuestas: {
        201: respuesta('Negocio registrado, con la sesión de quien lo registró iniciada.', {
          negocio: {
            id: ID_NEGOCIO_NUEVO,
            nombre: 'Café La Esquina',
            nit: '901234567',
            ciudad: 'Medellín',
            regimenImpuesto: 'responsable_inc',
            propinaSugerida: '10',
            suscripcion: {
              plan: 'restaurante',
              nombrePlan: 'Restaurante',
              enPrueba: true,
              cicloPago: null,
              precio: '120000',
              venceEl: '2026-12-19',
              graciaHasta: '2026-12-22',
              diasRestantes: 30,
              suspendidaAMano: false,
              estado: 'prueba',
              ajustes: SIN_AJUSTES,
            },
            ...PLAN_RESTAURANTE,
          },
          tokenAcceso: TOKEN_EJEMPLO,
          refreshToken: `${ID_NEGOCIO_NUEVO}.Qm9vbGVhbnNBcmVGdW5CdXRUaGlzSXNKdXN0QW5FeGFtcGxl`,
          expiraEnSegundos: 900,
          usuario: {
            id: 'a9b8c7d6-e5f4-4321-9a8b-7c6d5e4f3a2b',
            nombre: 'Kevin Acevedo',
            email: 'kevin@zenda.test',
            rol: 'administrador_zenda',
          },
        }),
        403: respuesta('El registro está cerrado en este servidor.', {
          error: {
            code: 'REGISTRO_DESHABILITADO',
            message: 'El registro de negocios nuevos no está disponible',
          },
        }),
      },
      errores: ['400', '409', '429'],
    }),
  },

  '/negocios/actual': {
    get: operacion({
      etiqueta: 'Negocios',
      resumen: 'Ver el negocio de la sesión',
      roles: TODOS,
      descripcion: `
Datos y configuración del negocio con el que se inició sesión: nombre, NIT, ciudad,
régimen de impuesto, **porcentaje de propina sugerida**, datos del recibo y **cobro por
Bre-B** (llave y QR). Todos los roles lo ven: la caja y los meseros muestran la llave y el QR
en la precuenta y en el cobro por transferencia.
${EXPLICACION_SUSCRIPCION}`,
      respuestas: { 200: respuesta('El negocio.', NEGOCIO_ACTUAL) },
    }),
    patch: operacion({
      etiqueta: 'Negocios',
      resumen: 'Cambiar la configuración del negocio',
      roles: ['administrador_zenda', 'dueno'],
      descripcion: `
Cambia la configuración del negocio. Envía solo lo que cambia. La suscripción no se cambia
aquí: el plan y la fecha los maneja el administrador de Zenda.

**Régimen de impuestos** (\`regimenImpuesto\`). Solo lo cambia el **administrador de Zenda**
(al dueño le responde 403). Decide si el negocio factura electrónicamente
(\`facturaElectronica\` en la respuesta):
- \`responsable_inc\` (INC 8 %) o \`franquicia_iva\` (IVA 19 %): factura electrónica.
- \`no_responsable\`: no cobra impuestos ni factura electrónicamente. En cada cobro se emite un
  **recibo de venta** con numeración propia (ver \`recibo\` en el pedido).
- Cambiarlo ajusta el impuesto de los productos: a no responsable, todos quedan sin impuesto;
  de no responsable a INC o IVA, todos llevan el del régimen (revisa los que no lo causan);
  entre INC e IVA, se cambia uno por otro. Las ventas pasadas no cambian. Queda en la
  **auditoría** (\`cambiar_regimen_impuesto\`). ⚠️ Confírmalo con un contador.

**Datos del recibo** (\`direccion\`, \`telefono\`, \`pieRecibo\`): aparecen en el recibo de
venta. \`null\` los borra.

**Valor del domicilio** (\`valorDomicilio\`): el que se propone en cada pedido a domicilio;
en cada pedido se puede cambiar (por ejemplo, si es lejos). Por defecto, $3.000. El cambio queda
en la **auditoría** (\`cambiar_valor_domicilio\`).

**Cobro por Bre-B** (\`llaveBreB\`, \`qrBreB\`): salen en la precuenta y en el cobro por
transferencia, para que el cliente pague desde la app de su banco. \`null\` los borra.
- \`llaveBreB\`: la llave del negocio. Se acepta un celular (10 dígitos que empiezan en 3), un
  correo, un documento sin puntos, una llave que empieza por \`@\` o un código de comercio (\`00\`
  y 8 dígitos). Los números se guardan sin espacios ni puntos y el correo en minúsculas.
- \`qrBreB\`: el **contenido** del QR que el banco le dio al negocio (el texto que lleva el
  código, hasta 512 caracteres), no la imagen. La app lo lee de una foto y lo vuelve a dibujar.
- El cambio queda en la **auditoría** con el valor anterior (\`cambiar_cobro_bre_b\`): es por
  donde entra la plata de las transferencias.
- Zenda no confirma los pagos: la caja revisa en su banco que la plata llegó.

**Etiquetas de la balanza** (\`balanzaDigitosPlu\`, solo SuperZenda): cuántos dígitos usa el PLU
en las etiquetas que imprime la balanza (de 4 a 6; por defecto 5). Ver
\`GET /productos/codigo/{codigo}\`. En un restaurante responde 422 \`BALANZA_NO_APLICA\`.

**Propina sugerida** (\`propinaSugerida\`, Ley 1935 de 2018). Solo se sugiere en los pedidos de
mesa (es por el servicio a la mesa).
- Entre **0 y 10 %**. La ley no permite sugerir más del 10 % (si no, 400).
- En **0** el negocio no sugiere propina; el cliente igual puede darla si quiere.
- La propina sugerida de cada pedido se calcula sobre el **subtotal antes de impuestos**.
  ⚠️ Confírmalo con un contador.
- El cambio queda en la **auditoría** con el valor anterior (\`cambiar_propina_sugerida\`).`,
      cuerpo: cuerpo(esquemaConfiguracionNegocio, {
        ejemplo: { regimenImpuesto: 'no_responsable', direccion: 'Carrera 2 # 98-22' },
        descripciones: {
          propinaSugerida:
            'Porcentaje de 0 a 10, con máximo 2 decimales. 0 desactiva la sugerencia. En un ' +
            'supermercado (SuperZenda) solo 0: no hay propina (422 `PROPINA_NO_APLICA`).',
          valorDomicilio: 'Valor del domicilio por defecto, en pesos.',
          llaveBreB: 'Llave Bre-B del negocio. null la borra.',
          qrBreB: 'Contenido del QR de cobro del banco (no la imagen). null lo borra.',
          balanzaDigitosPlu: 'SuperZenda. Dígitos del PLU en las etiquetas de la balanza (4 a 6).',
        },
      }),
      respuestas: {
        200: respuesta('Configuración actualizada.', {
          ...NEGOCIO_ACTUAL,
          propinaSugerida: '8',
          valorDomicilio: '3500',
        }),
      },
      errores: ['400'],
    }),
  },

  '/negocios/actual/suscripcion/pagos': {
    post: operacion({
      etiqueta: 'Negocios',
      resumen: 'Registrar el pago del plan de Zenda',
      roles: ['administrador_zenda'],
      descripcion: `
El negocio pagó su plan: se guarda el plan y el ciclo (sale de la prueba), y el último día
pagado (\`venceEl\`) se corre **1 mes** (mensual) o **1 año** (anual).

**Desde cuándo se cuenta**
- Si la cuenta funciona (en prueba, al día, por vencer o vencida en los 3 días de gracia), se
  suma al vencimiento: no pierde días de la prueba ni de lo que ya pagó, y su fecha de pago se
  conserva (si vencía el 19, sigue venciendo el 19).
- Si estaba **suspendida** por la fecha, se cuenta desde hoy: no se cobran los días en que no
  pudo trabajar.
- Si Zenda la había suspendido a mano, el pago la reactiva.

**Si cambia de plan o de ciclo**
- Cambia de plan: el límite de usuarios y el precio acordado vuelven a los del plan nuevo, y los
  módulos agregados o quitados se acomodan a él (no se agrega lo que el plan ya trae).
- Cambia de ciclo (mensual a anual o al revés): el precio acordado vuelve al del plan, porque
  era el de un mes o el de un año.

Queda en la **auditoría** (\`registrar_pago_suscripcion\`) con la suscripción anterior, la
nueva y la nota. El negocio puede volver a ingresar de inmediato.

📡 Avisa en tiempo real con \`negocio:plan\`.`,
      cuerpo: cuerpo(esquemaPagoSuscripcion, {
        ejemplo: { plan: 'restaurante', cicloPago: 'mensual', nota: 'Nequi, $120.000' },
        descripciones: {
          plan: 'Clave de un plan del catálogo (`GET /planes`). Si no existe o está archivado, 422 `PLAN_NO_EXISTE`.',
          cicloPago: '`mensual` (1 mes) o `anual` (1 año).',
          nota: 'Opcional, para la auditoría: cómo y cuánto pagó. Máximo 200 caracteres.',
        },
      }),
      respuestas: {
        200: respuesta('El negocio, con la suscripción al día.', {
          ...NEGOCIO_ACTUAL,
          suscripcion: {
            ...SUSCRIPCION_AL_DIA,
            venceEl: '2027-01-19',
            graciaHasta: '2027-01-22',
            diasRestantes: 60,
          },
        }),
      },
      errores: ['400', '422'],
    }),
  },

  '/negocios/actual/suscripcion': {
    patch: operacion({
      etiqueta: 'Negocios',
      resumen: 'Corregir la suscripción y armar el plan personalizado',
      roles: ['administrador_zenda'],
      descripcion: `
Corrige la suscripción a mano y arma el **plan personalizado** del negocio. Envía solo lo que
cambia. Para un pago normal usa \`POST /negocios/actual/suscripcion/pagos\`, que calcula la
fecha.

**Suscripción**
- \`plan\`: clave de un plan del catálogo (\`GET /planes\`); si no existe o está archivado,
  422 \`PLAN_NO_EXISTE\`; si es del otro tipo de negocio (un plan de restaurante para un
  supermercado), 422 \`PLAN_DE_OTRO_TIPO\`. Cambiarlo no cambia la prueba: un negocio en prueba pasa a probar
  otro plan.
- \`enPrueba\`: \`true\` lo vuelve a la prueba (borra el ciclo de pago; no se puede enviar
  junto con \`cicloPago\`). \`false\` lo saca de la prueba: necesita un ciclo (si no lo
  tiene, 422 \`FALTA_CICLO_DE_PAGO\`).
- \`cicloPago\`: \`mensual\` o \`anual\`. Dar un ciclo a un negocio en prueba lo saca de ella.
- \`venceEl\`: último día pagado (AAAA-MM-DD, fecha de Colombia). Sirve para dar días de
  cortesía o corregir un error.
- \`suspendida\`: \`true\` suspende la cuenta aunque la fecha no haya vencido (nadie del
  negocio entra, salvo el administrador de Zenda); \`false\` la reactiva si la fecha está al
  día.

**Plan personalizado** (se guarda como diferencia con el plan, en \`suscripcion.ajustes\`)
- \`modulos\`: los módulos que el negocio debe tener activos, como quedan los interruptores.
  Se guarda lo que se agrega y lo que se quita frente al plan: si después cambia lo que trae el
  plan, al negocio le llega sin perder sus ajustes. \`[]\` deja solo lo que viene en todos los
  planes.
- \`maxUsuarios\`: límite propio de usuarios (1 a 1000); \`null\` = el del plan.
- \`maxCajas\` (solo SuperZenda): límite propio de cajas (1 a 100), por ejemplo una caja
  adicional que se cobra aparte; \`null\` = el del plan. En un restaurante responde 422
  \`CAJAS_SOLO_EN_SUPERMERCADOS\`.
- \`precioAcordado\`: lo que paga por su ciclo si se acordó otro precio; \`null\` = el del
  plan.
- Si cambia de plan sin enviar estos valores, los límites y el precio vuelven a los del plan nuevo
  y los módulos agregados o quitados se acomodan a él. Si cambia de ciclo, el precio acordado
  vuelve al del plan.

**Qué pasa al apagar un módulo:** sus rutas responden 403 \`MODULO_NO_INCLUIDO\` (Swagger dice
en cada ruta qué módulo necesita), pero lo que estaba en curso se termina: un domicilio que ya
salió se entrega y se liquida. Los datos no se borran: si se vuelve a encender, están ahí. Bajar
el límite de usuarios no desactiva a nadie: solo impide sumar otro.

Queda en la **auditoría** (\`cambiar_suscripcion\`) con la suscripción anterior y la nueva.

📡 Avisa en tiempo real con \`negocio:plan\`.`,
      cuerpo: cuerpo(esquemaAjusteSuscripcion, {
        ejemplo: {
          plan: 'esencial',
          modulos: ['domicilios'],
          maxUsuarios: 5,
          precioAcordado: '85000',
        },
        descripciones: {
          plan: 'Clave de un plan del catálogo (`GET /planes`).',
          enPrueba: '`true` vuelve a la prueba; `false` la termina (necesita ciclo).',
          cicloPago: '`mensual` o `anual`.',
          venceEl: 'Último día pagado, AAAA-MM-DD.',
          suspendida: '`true` suspende la cuenta; `false` quita la suspensión a mano.',
          modulos: 'Módulos que debe tener activos. Claves de `GET /planes` (`modulos`).',
          maxUsuarios: 'Límite propio de usuarios; `null` = el del plan.',
          maxCajas: 'Solo SuperZenda: límite propio de cajas; `null` = el del plan.',
          precioAcordado: 'Precio propio por su ciclo, en pesos; `null` = el del plan.',
        },
      }),
      respuestas: {
        200: respuesta('El negocio con su plan personalizado.', {
          ...NEGOCIO_ACTUAL,
          suscripcion: {
            ...SUSCRIPCION_AL_DIA,
            plan: 'esencial',
            nombrePlan: 'Esencial',
            precio: '85000',
            ajustes: {
              modulosAgregados: ['domicilios'],
              modulosQuitados: [],
              maxUsuarios: 5,
              maxCajas: null,
              precioAcordado: '85000',
            },
          },
          modulos: ['domicilios'],
          maxUsuarios: 5,
          maxCajas: null,
        }),
      },
      errores: ['400', '422'],
    }),
  },
};
