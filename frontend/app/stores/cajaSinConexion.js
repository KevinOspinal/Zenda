// @ts-check
// La caja rápida sin internet (SuperZenda, fase S7).
// - Catálogo en el equipo: los productos activos (con códigos y PLU), las teclas rápidas y las
//   promociones de hoy. Se actualiza cada 15 minutos y al volver la señal; sin internet, el
//   escaneo busca ahí.
// - Ventas guardadas: si no hay internet al cobrar, la venta se guarda en el equipo con su hora
//   y se envía sola al volver, en orden. El API no la duplica (uuidOffline). Si el API no la
//   recibe (por ejemplo, un precio cambió), queda "con problema" para resolverla: nunca se borra
//   sola.
// - "Sin señal": cuando una petición falla por la conexión, la caja trabaja con lo del equipo y
//   revisa cada 30 segundos si ya volvió (GET /health), sin hacer esperar a quien cobra. Si la
//   app se abrió sin internet (la sesión está sin confirmar), empieza así.
// - Comprobante: una venta guardada se puede imprimir como comprobante provisional, con los
//   datos del negocio guardados junto con el catálogo.
import { buscarEnCatalogo, guardarCatalogo, guardarDato, leerDato } from '~/offline/catalogo.js';
import {
  actualizarVentaSinEnviar,
  guardarVentaSinEnviar,
  quitarVentaSinEnviar,
  ventasSinEnviar,
} from '~/offline/ventas.js';

/** @typedef {import('~/offline/ventas.js').VentaSinEnviar} VentaSinEnviar */

/** Cada cuánto se actualiza el catálogo del equipo. */
const ACTUALIZAR_CATALOGO_MS = 15 * 60 * 1000;
/** Cada cuánto se revisa la señal y se envían las ventas guardadas. */
const REVISAR_MS = 30 * 1000;
/** Dígitos del PLU en las etiquetas de la balanza si el negocio no dice otra cosa. */
const DIGITOS_PLU_POR_DEFECTO = 5;

export const useCajaSinConexionStore = defineStore('cajaSinConexion', () => {
  const sesion = useSesionStore();
  const conexion = useConexionStore();
  const negocioStore = useNegocioStore();

  /** Falló una petición por la conexión y todavía no se sabe si volvió. */
  const sinSenal = ref(false);
  /** Sin red en el equipo o sin señal del API: se vende con lo del equipo. */
  const sinConexion = computed(() => !conexion.enLinea || sinSenal.value);

  const catalogo = ref(
    /** @type {{ productos: number, actualizadoEn: number | null }} */ ({
      productos: 0,
      actualizadoEn: null,
    }),
  );
  const actualizandoCatalogo = ref(false);
  const ventas = ref(/** @type {VentaSinEnviar[]} */ ([]));
  const enviando = ref(false);
  const conProblema = computed(() => ventas.value.filter((venta) => venta.estado === 'error'));

  const tenantId = () => sesion.negocio?.id ?? '';
  const digitosPlu = () =>
    /** @type {any} */ (sesion.negocio)?.balanzaDigitosPlu ?? DIGITOS_PLU_POR_DEFECTO;

  /** @param {unknown} error */
  function alFallar(error) {
    if (esFallaPasajera(error)) sinSenal.value = true;
  }

  // ───────────────────────────── Catálogo ─────────────────────────────

  /** Trae los productos activos y los guarda en el equipo (si hay señal). */
  async function actualizarCatalogo() {
    const negocio = tenantId();
    if (!negocio || actualizandoCatalogo.value) return;
    actualizandoCatalogo.value = true;
    try {
      const [productos, datosDelNegocio] = await Promise.all([
        useApi().get('/productos', { activo: true }),
        // Para el comprobante de una venta guardada (dirección, teléfono, Bre-B).
        negocioStore.cargar({ forzar: true }).catch(() => null),
      ]);
      await guardarCatalogo(negocio, productos);
      if (datosDelNegocio) await guardarDato(negocio, 'negocio', datosDelNegocio);
      catalogo.value = { productos: productos.length, actualizadoEn: Date.now() };
      await guardarDato(negocio, 'catalogo', catalogo.value);
      sinSenal.value = false;
    } catch (error) {
      alFallar(error);
    } finally {
      actualizandoCatalogo.value = false;
    }
  }

  /**
   * El producto de un código, del catálogo del equipo.
   * @param {string} codigo
   */
  function buscarProducto(codigo) {
    return buscarEnCatalogo(tenantId(), codigo, digitosPlu()).catch(() => null);
  }

  /**
   * Guarda algo que la caja usa sin internet (teclas rápidas, promociones de hoy).
   * @param {string} clave
   * @param {unknown} valor
   */
  function recordar(clave, valor) {
    return guardarDato(tenantId(), clave, valor).catch(() => {});
  }

  /**
   * Lo guardado con `recordar`, o undefined.
   * @param {string} clave
   */
  function recordado(clave) {
    return leerDato(tenantId(), clave).catch(() => undefined);
  }

  // ───────────────────────────── Ventas guardadas ─────────────────────────────

  async function cargarVentas() {
    ventas.value = await ventasSinEnviar(tenantId()).catch(() => []);
  }

  /**
   * Guarda una venta cobrada sin internet, con la hora en que se vendió.
   * @param {Record<string, any>} cuerpo El de POST /ventas.
   * @param {import('~/utils/ventaRapida.js').LineaDeVenta[]} lineas
   * @param {VentaSinEnviar['descuentos']} [descuentos] Los de las promociones, por línea.
   * @returns {Promise<VentaSinEnviar>}
   */
  async function guardarVenta(cuerpo, lineas, descuentos = {}) {
    /** @type {VentaSinEnviar} */
    const venta = {
      uuidOffline: cuerpo.uuidOffline,
      tenantId: tenantId(),
      cuerpo: { ...cuerpo, vendidaEn: new Date().toISOString() },
      lineas,
      total: cuerpo.totalEsperado,
      descuentos,
      creadaEn: Date.now(),
      estado: 'pendiente',
      error: null,
    };
    await guardarVentaSinEnviar(venta);
    sinSenal.value = true;
    await cargarVentas();
    return venta;
  }

  /**
   * El comprobante provisional de una venta guardada, listo para imprimir con ReciboDeVenta.
   * Los datos del negocio: los de esta sesión, los guardados con el catálogo o, si no hay, los
   * de la sesión (sin dirección ni teléfono).
   * @param {VentaSinEnviar} venta
   * @returns {Promise<{ pedido: ReturnType<typeof pedidoDeLaVentaGuardada>, negocio: any }>}
   */
  async function comprobanteDe(venta) {
    const negocio =
      negocioStore.datos ?? (await recordado('negocio')) ?? /** @type {any} */ (sesion.negocio);
    const pedido = pedidoDeLaVentaGuardada(venta, {
      encabezado: encabezadoDelRecibo(negocio ?? {}),
      atendio: sesion.usuario?.nombre ?? null,
    });
    return { pedido, negocio };
  }

  /** Envía las pendientes, de la más vieja a la más nueva. Para en la primera falla de red. */
  async function enviarPendientes() {
    if (enviando.value) return;
    enviando.value = true;
    try {
      for (const venta of await ventasSinEnviar(tenantId())) {
        if (venta.estado !== 'pendiente') continue;
        try {
          await useApi().post('/ventas', venta.cuerpo, { silencioso: true });
          await quitarVentaSinEnviar(venta.uuidOffline);
          sinSenal.value = false;
        } catch (error) {
          if (esFallaPasajera(error)) {
            sinSenal.value = true;
            break;
          }
          // El API no la recibió: queda con el motivo, para resolverla.
          await actualizarVentaSinEnviar(venta.uuidOffline, {
            estado: 'error',
            error: {
              codigo: error instanceof ErrorApi ? error.codigo : 'ERROR',
              mensaje: error instanceof ErrorApi ? error.message : MENSAJE_ERROR_GENERICO,
            },
          });
        }
      }
    } finally {
      enviando.value = false;
      await cargarVentas();
    }
  }

  /** @param {string} uuidOffline Una con problema: se intenta otra vez. */
  async function reintentar(uuidOffline) {
    await actualizarVentaSinEnviar(uuidOffline, { estado: 'pendiente', error: null });
    await enviarPendientes();
  }

  /**
   * Una venta que no entró porque un precio o una promoción cambió: se registra con el total de
   * hoy. La diferencia va al pago en efectivo (o al primero) y se verá en el arqueo.
   * @param {string} uuidOffline
   * @returns {Promise<string>} El total con el que quedó.
   */
  async function registrarConElTotalDeHoy(uuidOffline) {
    const venta = ventas.value.find((guardada) => guardada.uuidOffline === uuidOffline);
    if (!venta) throw new Error('La venta ya no está en el equipo');

    // 1. Los precios y las promociones de hoy.
    const ids = [...new Set(venta.lineas.map((linea) => linea.productoId))];
    const [productos, promociones] = await Promise.all([
      Promise.all(ids.map((id) => useApi().get(`/productos/${id}`))),
      sesion.tiene('promociones') ? useApi().get('/promociones/hoy') : Promise.resolve([]),
    ]);
    const { lineas } = actualizarPrecios(venta.lineas, productos);
    const total = montoComoTexto(totalConPromociones(lineas, promociones).total);

    // 2. Los pagos con ese total.
    const pagos = pagosConElTotalNuevo(venta.cuerpo.pagos, total);
    if (!pagos) throw new Error('No se puede ajustar el pago a ese total. Habla con el dueño.');

    // 3. Otra vez a la cola, ya con el total de hoy.
    await actualizarVentaSinEnviar(uuidOffline, {
      cuerpo: { ...venta.cuerpo, totalEsperado: total, pagos },
      lineas,
      estado: 'pendiente',
      error: null,
    });
    await enviarPendientes();
    return total;
  }

  /** @param {string} uuidOffline La quita del equipo: no se registra nunca. */
  async function descartar(uuidOffline) {
    await quitarVentaSinEnviar(uuidOffline);
    await cargarVentas();
  }

  // ───────────────────────────── Revisión periódica ─────────────────────────────

  /** Revisa la señal, envía lo guardado y actualiza el catálogo si ya es viejo. */
  async function revisar() {
    if (!tenantId() || !conexion.enLinea) return;
    if (sinSenal.value) {
      try {
        await useApi().get('/health');
        sinSenal.value = false;
      } catch (error) {
        alFallar(error);
        return;
      }
    }
    if (ventas.value.some((venta) => venta.estado === 'pendiente')) await enviarPendientes();
    const actualizadoEn = catalogo.value.actualizadoEn ?? 0;
    if (!sinSenal.value && Date.now() - actualizadoEn > ACTUALIZAR_CATALOGO_MS) {
      await actualizarCatalogo();
    }
  }

  let iniciada = false;
  const revisionPeriodica = useIntervalFn(revisar, REVISAR_MS, { immediate: false });
  // Al volver la red y el tiempo real, se revisa de una vez.
  watch(
    () => conexion.enLinea && conexion.socketConectado,
    (conectado) => {
      if (!conectado || !iniciada) return;
      sinSenal.value = false;
      revisar();
    },
  );

  /** Al entrar a la caja: carga lo guardado y empieza a revisar cada 30 segundos. */
  async function iniciar() {
    // La app se abrió sin internet: se empieza con lo del equipo.
    if (sesion.sinConfirmar) sinSenal.value = true;
    const guardado = await recordado('catalogo');
    if (guardado) catalogo.value = guardado;
    await cargarVentas();
    iniciada = true;
    revisionPeriodica.resume();
    return revisar();
  }

  return {
    sinSenal,
    sinConexion,
    catalogo,
    actualizandoCatalogo,
    ventas,
    enviando,
    conProblema,
    alFallar,
    actualizarCatalogo,
    buscarProducto,
    recordar,
    recordado,
    cargarVentas,
    guardarVenta,
    comprobanteDe,
    enviarPendientes,
    reintentar,
    registrarConElTotalDeHoy,
    descartar,
    revisar,
    iniciar,
  };
});
