// @ts-check
// La caja rápida de SuperZenda: la venta que se está escaneando, las ventas en espera y el
// cobro de una sola vez (POST /ventas).
//
// - La venta vive en la caja y se guarda en el dispositivo: si la página se recarga o se va la
//   luz, sigue ahí. Es de este negocio: si en la caja entra otro negocio, empieza limpia.
// - Cada escaneo busca el producto en el API (GET /productos/codigo/:codigo) y lo recuerda unos
//   minutos: el mismo producto escaneado otra vez entra al instante. Los escaneos se atienden en
//   orden aunque la pistola dispare varios seguidos.
// - Sin internet (fase S7, ver el store cajaSinConexion): el escaneo busca en el catálogo del
//   equipo y el cobro se guarda en el equipo; se envía solo al volver la señal. Si el cobro se
//   quedó sin respuesta, también se guarda: la venta lleva su uuid y el API no la cobra dos veces.
// - Quitar productos o cancelar la venta lo autoriza un supervisor (ver AutorizarEnCaja): este
//   store solo hace el cambio una vez autorizado.
// - Con el módulo de promociones, el total ya trae las de hoy (GET /promociones/hoy), con la
//   misma cuenta del API (utils/promociones.js).

/** @typedef {import('~/utils/ventaRapida.js').LineaDeVenta} LineaDeVenta */
/** @typedef {import('~/utils/ventaRapida.js').VentaEnEspera} VentaEnEspera */
/**
 * Lo que pasó con un escaneo.
 * @typedef {{ tipo: 'agregado', lineaId: string, producto: any }
 *   | { tipo: 'pesar', producto: any }
 *   | { tipo: 'cantidad', cantidad: string }
 *   | { tipo: 'error', mensaje: string }} ResultadoEscaneo
 */

/** Cuánto se recuerda un producto escaneado. Si cambió de precio, el cobro lo detecta igual. */
const RECORDAR_PRODUCTO_MS = 5 * 60 * 1000;
/** Productos recordados como máximo. */
const MAXIMO_RECORDADOS = 500;
/** Productos que se consultan a la vez al actualizar los precios. */
const CONSULTAS_A_LA_VEZ = 8;

/** @returns {{ tenantId: string, uuidVenta: string, lineas: LineaDeVenta[],
 *   enEspera: VentaEnEspera[] }} */
function ventaVacia(tenantId = '') {
  return { tenantId, uuidVenta: generarUuid(), lineas: [], enEspera: [] };
}

export const useVentaRapidaStore = defineStore('ventaRapida', () => {
  const sesion = useSesionStore();
  const caja = useCajaStore();
  const cajaSinConexion = useCajaSinConexionStore();
  const sonidos = useSonidos();

  /** La venta en curso y las que esperan, guardadas en el dispositivo. */
  const guardada = useLocalStorage('zenda:venta-rapida', ventaVacia(), { mergeDefaults: true });

  const lineas = computed(() => guardada.value.lineas);
  const enEspera = computed(() => guardada.value.enEspera);
  const uuidVenta = computed(() => guardada.value.uuidVenta);
  /** Las promociones que rigen hoy (vacío sin el módulo o mientras cargan). */
  const promocionesDeHoy = ref(
    /** @type {import('~/utils/promociones.js').PromocionDeHoy[]} */ ([]),
  );
  const conPromociones = computed(() => totalConPromociones(lineas.value, promocionesDeHoy.value));
  const total = computed(() => conPromociones.value.total);
  /** Lo que el cliente se ahorra con las promociones. */
  const ahorro = computed(() => conPromociones.value.ahorro);
  /** El descuento de cada línea que tiene promoción, por id de línea. */
  const descuentos = computed(() => conPromociones.value.descuentos);
  const articulos = computed(() => articulosDeVenta(lineas.value));
  const vacia = computed(() => lineas.value.length === 0);

  /** Cantidad escrita con "3*" que espera el siguiente producto. */
  const cantidadPendiente = ref(/** @type {string | null} */ (null));
  /** La línea elegida (la última que cambió): sobre ella actúan +, − y Suprimir. */
  const lineaElegidaId = ref('');

  /** Los productos que cambiaron de precio en el último cobro rechazado (TOTAL_CAMBIO). */
  const preciosQueCambiaron = ref(
    /** @type {{ nombre: string, antes: string, ahora: string }[]} */ ([]),
  );

  /** Teclas rápidas: el pan, los huevos, lo que no trae código. */
  const teclasRapidas = ref(/** @type {any[]} */ ([]));
  /** sin_cargar · cargando · listo · error */
  const estadoTeclas = ref('sin_cargar');

  /** @type {Map<string, { producto: any, guardadoEn: number }>} */
  const recordados = new Map();
  /** Los escaneos se atienden uno detrás de otro, en el orden en que llegaron. */
  let colaDeEscaneos = Promise.resolve();

  /**
   * Al entrar a la caja: si lo guardado es de otro negocio o está dañado, se empieza limpio.
   */
  function prepararParaElNegocio() {
    const tenantId = sesion.negocio?.id ?? '';
    const actual = guardada.value;
    const enEsperaValidas =
      Array.isArray(actual.enEspera) &&
      actual.enEspera.every((venta) => venta && sonLineasValidas(venta.lineas));
    if (actual.tenantId !== tenantId || !sonLineasValidas(actual.lineas) || !enEsperaValidas) {
      guardada.value = ventaVacia(tenantId);
    }
    lineaElegidaId.value = lineas.value.at(-1)?.id ?? '';
  }

  // ───────────────────────────── Escanear y agregar ─────────────────────────────

  /**
   * Atiende lo que llegó al campo de escaneo: un código, o "3*" y un código.
   * @param {string} texto
   * @returns {Promise<ResultadoEscaneo>}
   */
  function escanear(texto) {
    const resultado = colaDeEscaneos.then(() => atenderEscaneo(texto));
    colaDeEscaneos = resultado.then(
      () => {},
      () => {},
    );
    return resultado;
  }

  /**
   * @param {string} texto
   * @returns {Promise<ResultadoEscaneo>}
   */
  async function atenderEscaneo(texto) {
    // 1. Leer la cantidad y el código.
    const entrada = leerEntrada(texto);
    if (!entrada) return errorDeEscaneo('No entendimos la cantidad. Escribe, por ejemplo, 3*');
    if (entrada.cantidad) cantidadPendiente.value = entrada.cantidad;
    if (!entrada.codigo) {
      return { tipo: 'cantidad', cantidad: /** @type {string} */ (entrada.cantidad) };
    }

    // 2. Buscar el producto (el API acepta dígitos, letras y guiones).
    if (!/^[0-9A-Za-z-]{1,32}$/.test(entrada.codigo)) {
      cantidadPendiente.value = null;
      return errorDeEscaneo(`«${entrada.codigo}» no es un código válido`);
    }
    let producto;
    try {
      producto = await buscarPorCodigo(entrada.codigo);
    } catch (error) {
      // La cantidad escrita era para este producto: no se pasa al siguiente.
      cantidadPendiente.value = null;
      if (error instanceof ErrorApi && error.codigo === 'PRODUCTO_NO_ENCONTRADO') {
        return errorDeEscaneo(error.mensajeTecnico ?? `No encontramos el código ${entrada.codigo}`);
      }
      return errorDeEscaneo(
        error instanceof ErrorApi && error.codigo === 'SIN_CONEXION'
          ? 'Sin señal: no pudimos buscar el producto. Intenta de nuevo.'
          : error instanceof Error
            ? error.message
            : MENSAJE_ERROR_GENERICO,
      );
    }

    // 3. Una etiqueta de la balanza trae el peso; si no, como cualquier producto elegido.
    if (producto.cantidadEtiqueta) {
      cantidadPendiente.value = null;
      return agregarProducto(producto, { cantidad: producto.cantidadEtiqueta, pesado: true });
    }
    return agregarElegido(producto);
  }

  /**
   * Agrega un producto escaneado, de una tecla rápida o buscado: con la cantidad escrita con
   * "3*" o una unidad. Lo que se pesa y no trae cantidad se pesa en la caja (`pesar`).
   * @param {any} producto Como lo manda el API.
   * @returns {ResultadoEscaneo}
   */
  function agregarElegido(producto) {
    const cantidad = cantidadPendiente.value;
    cantidadPendiente.value = null;
    const aGranel = datosDeUnidad(producto.unidad).aGranel;
    if (aGranel && !cantidad) {
      if (!producto.activo) return errorDeEscaneo(noDisponible(producto));
      return { tipo: 'pesar', producto };
    }
    return agregarProducto(producto, { cantidad: cantidad ?? '1', pesado: aGranel });
  }

  /**
   * Agrega un producto a la venta (escaneado, de una tecla rápida, buscado o pesado).
   * @param {any} producto Como lo manda el API.
   * @param {{ cantidad: string, pesado: boolean }} datos
   * @returns {ResultadoEscaneo}
   */
  function agregarProducto(producto, { cantidad, pesado }) {
    if (!producto.activo) return errorDeEscaneo(noDisponible(producto));
    const resultado = agregarALaVenta(lineas.value, producto, {
      cantidad,
      pesado,
      idNuevo: generarUuid(),
    });
    if ('error' in resultado) return errorDeEscaneo(resultado.error);
    guardada.value.lineas = resultado.lineas;
    lineaElegidaId.value = resultado.lineaId;
    sonidos.productoAgregado();
    return { tipo: 'agregado', lineaId: resultado.lineaId, producto };
  }

  /**
   * El producto de un código, del API o de los recordados.
   * @param {string} codigo
   */
  async function buscarPorCodigo(codigo) {
    const recordado = recordados.get(codigo);
    if (recordado && Date.now() - recordado.guardadoEn < RECORDAR_PRODUCTO_MS) {
      return recordado.producto;
    }
    // Sin conexión, directo al catálogo del equipo: no se hace esperar a quien cobra.
    if (cajaSinConexion.sinConexion) return buscarEnElEquipo(codigo);
    let producto;
    try {
      producto = await useApi().get(`/productos/codigo/${encodeURIComponent(codigo)}`);
    } catch (error) {
      if (!esFallaPasajera(error)) throw error;
      cajaSinConexion.alFallar(error);
      return buscarEnElEquipo(codigo);
    }
    if (recordados.size >= MAXIMO_RECORDADOS) recordados.clear();
    recordados.set(codigo, { producto, guardadoEn: Date.now() });
    return producto;
  }

  /**
   * El producto de un código en el catálogo del equipo (sin internet).
   * @param {string} codigo
   */
  async function buscarEnElEquipo(codigo) {
    const producto = await cajaSinConexion.buscarProducto(codigo);
    if (producto) return producto;
    throw new Error(`Sin internet: el código ${codigo} no está en el catálogo de este equipo.`);
  }

  /** @param {string} mensaje @returns {ResultadoEscaneo} */
  function errorDeEscaneo(mensaje) {
    sonidos.error();
    return { tipo: 'error', mensaje };
  }

  /** Trae las teclas rápidas (GET /productos/teclas-rapidas). */
  async function cargarTeclasRapidas() {
    if (estadoTeclas.value !== 'listo') estadoTeclas.value = 'cargando';
    try {
      teclasRapidas.value = await useApi().get('/productos/teclas-rapidas');
      estadoTeclas.value = 'listo';
      cajaSinConexion.recordar('teclas', teclasRapidas.value);
    } catch (error) {
      // Sin internet, las que se guardaron en el equipo.
      cajaSinConexion.alFallar(error);
      const guardadas = await cajaSinConexion.recordado('teclas');
      if (guardadas) {
        teclasRapidas.value = guardadas;
        estadoTeclas.value = 'listo';
      } else if (estadoTeclas.value !== 'listo') {
        estadoTeclas.value = 'error';
      }
    }
  }

  /** Trae las promociones de hoy, si el negocio tiene el módulo. Sin ellas, la caja sigue. */
  async function cargarPromociones() {
    if (!sesion.tiene('promociones')) {
      promocionesDeHoy.value = [];
      return;
    }
    try {
      promocionesDeHoy.value = await useApi().get('/promociones/hoy');
      cajaSinConexion.recordar('promociones', {
        dia: diaEnColombia(),
        promociones: promocionesDeHoy.value,
      });
    } catch (error) {
      // Sin internet, las guardadas si son de hoy. Si no cargan, el API las aplica igual y
      // responde TOTAL_CAMBIO: ahí se vuelven a pedir.
      cajaSinConexion.alFallar(error);
      const guardadas = await cajaSinConexion.recordado('promociones');
      if (guardadas?.dia === diaEnColombia()) promocionesDeHoy.value = guardadas.promociones;
    }
  }

  /**
   * Lo que vale una venta (la de ahora o una en espera) con las promociones de hoy.
   * @param {LineaDeVenta[]} lineasDeLaVenta
   */
  function totalDe(lineasDeLaVenta) {
    return totalConPromociones(lineasDeLaVenta, promocionesDeHoy.value).total;
  }

  // ───────────────────────────── Cambiar la venta ─────────────────────────────

  /**
   * Cambia la cantidad de una línea. Bajarla es quitar: lo autoriza antes un supervisor.
   * @param {string} lineaId
   * @param {string} cantidad
   * @returns {string | null} El problema, o null si se cambió.
   */
  function cambiarCantidad(lineaId, cantidad) {
    const resultado = cambiarCantidadDeLinea(lineas.value, lineaId, cantidad);
    if ('error' in resultado) return resultado.error;
    guardada.value.lineas = resultado.lineas;
    lineaElegidaId.value = lineaId;
    return null;
  }

  /**
   * Quita una línea (ya autorizado).
   * @param {string} lineaId
   */
  function quitarLinea(lineaId) {
    const indice = lineas.value.findIndex((linea) => linea.id === lineaId);
    if (indice === -1) return;
    guardada.value.lineas = lineas.value.filter((linea) => linea.id !== lineaId);
    // Queda elegida la de al lado, para seguir con el teclado.
    lineaElegidaId.value = (lineas.value[indice] ?? lineas.value[indice - 1])?.id ?? '';
    sonidos.productoQuitado();
  }

  /**
   * Mueve la línea elegida hacia arriba (-1) o hacia abajo (1).
   * @param {-1 | 1} paso
   */
  function moverEleccion(paso) {
    if (vacia.value) return;
    const indice = lineas.value.findIndex((linea) => linea.id === lineaElegidaId.value);
    const nuevo = Math.min(
      Math.max((indice === -1 ? lineas.value.length : indice) + paso, 0),
      lineas.value.length - 1,
    );
    lineaElegidaId.value = /** @type {LineaDeVenta} */ (lineas.value[nuevo]).id;
  }

  /** Empieza una venta nueva (después de cobrar o de cancelar la actual, ya autorizado). */
  function ventaNueva() {
    guardada.value.lineas = [];
    guardada.value.uuidVenta = generarUuid();
    cantidadPendiente.value = null;
    lineaElegidaId.value = '';
  }

  /**
   * Autoriza quitar productos o cancelar una venta (POST /autorizaciones). Queda en la
   * auditoría. Sin credenciales, autoriza quien está en la caja (si su rol puede).
   * @param {'quitar_producto' | 'cancelar_venta'} accion
   * @param {{ productoId: string, cantidad: string }[]} productos
   * @param {{ supervisorId: string, pin: string }} [credenciales]
   * @returns {Promise<{ autorizadoPor: { id: string, nombre: string } }>}
   */
  function autorizar(accion, productos, credenciales) {
    return useApi().post('/autorizaciones', { accion, productos, ...credenciales });
  }

  // ───────────────────────────── Ventas en espera ─────────────────────────────

  /**
   * Guarda la venta actual para seguir después y empieza una nueva.
   * @returns {string | null} El problema, o null si quedó en espera.
   */
  function ponerEnEspera() {
    if (vacia.value) return 'No hay nada que guardar: la venta está vacía.';
    if (enEspera.value.length >= MAXIMO_EN_ESPERA) {
      return `Ya hay ${MAXIMO_EN_ESPERA} ventas en espera. Cobra o descarta una primero.`;
    }
    guardada.value.enEspera = [
      ...enEspera.value,
      { uuidVenta: uuidVenta.value, lineas: lineas.value, guardadaEn: new Date().toISOString() },
    ];
    ventaNueva();
    return null;
  }

  /**
   * Sigue con una venta en espera. Si la actual tiene productos, queda en espera en su lugar.
   * @param {string} uuid
   * @returns {string | null} El problema, o null si se recuperó.
   */
  function recuperarDeEspera(uuid) {
    const venta = enEspera.value.find((enLaLista) => enLaLista.uuidVenta === uuid);
    if (!venta) return 'Esa venta ya no está en espera.';
    const resto = enEspera.value.filter((enLaLista) => enLaLista.uuidVenta !== uuid);
    if (!vacia.value) {
      resto.push({
        uuidVenta: uuidVenta.value,
        lineas: lineas.value,
        guardadaEn: new Date().toISOString(),
      });
    }
    guardada.value.enEspera = resto;
    guardada.value.lineas = venta.lineas;
    guardada.value.uuidVenta = venta.uuidVenta;
    cantidadPendiente.value = null;
    lineaElegidaId.value = venta.lineas.at(-1)?.id ?? '';
    return null;
  }

  /**
   * Descarta una venta en espera (ya autorizado: es cancelar una venta).
   * @param {string} uuid
   */
  function descartarDeEspera(uuid) {
    guardada.value.enEspera = enEspera.value.filter((venta) => venta.uuidVenta !== uuid);
  }

  // ───────────────────────────── Cobrar ─────────────────────────────

  /**
   * Cobra la venta (POST /ventas). Sin internet, o si el cobro se queda sin respuesta, la venta
   * se guarda en el equipo y se envía sola al volver la señal (`sinConexion: true`): el API no la
   * cobra dos veces aunque sí hubiera llegado.
   * @param {{ pagos: ReturnType<typeof pagosParaApi>, clienteId?: string }} datos
   * @returns {Promise<{ pedido: any, cambio: string, advertencias: any[], repetida: boolean,
   *   sinConexion?: boolean }>}
   * @throws {ErrorApi} TOTAL_CAMBIO ya con los precios puestos al día; CAJA_CERRADA;
   *   CAJA_DE_OTRA_PERSONA; etc.
   */
  async function cobrar({ pagos, clienteId }) {
    // La venta va al turno de la caja de este equipo.
    const cuerpo = caja.conLaCaja({
      uuidOffline: uuidVenta.value,
      items: itemsParaApi(lineas.value),
      totalEsperado: montoComoTexto(total.value),
      pagos,
      ...(clienteId ? { clienteId } : {}),
    });
    preciosQueCambiaron.value = [];
    if (cajaSinConexion.sinConexion) return guardarEnElEquipo(cuerpo, pagos);
    try {
      const respuesta = await useApi().post('/ventas', cuerpo);
      ventaNueva();
      sonidos.cobroRegistrado();
      return respuesta;
    } catch (error) {
      // Sin respuesta, la venta pudo llegar o no: se guarda y se envía después.
      if (esFallaPasajera(error)) {
        cajaSinConexion.alFallar(error);
        return guardarEnElEquipo(cuerpo, pagos);
      }
      if (error instanceof ErrorApi && error.codigo === 'TOTAL_CAMBIO') {
        // Cambió un precio o una promoción: se ponen al día los dos.
        [preciosQueCambiaron.value] = await Promise.all([
          actualizarLosPrecios(),
          cargarPromociones(),
        ]);
      }
      if (error instanceof ErrorApi && error.codigo === 'CAJA_CERRADA') caja.alCerrarse();
      // Otra persona abrió esta caja: la caja lo dice y deja elegir otra.
      if (error instanceof ErrorApi && error.codigo === 'CAJA_DE_OTRA_PERSONA') caja.cargarTurno();
      throw error;
    }
  }

  /**
   * Guarda la venta cobrada en el equipo y empieza la siguiente.
   * @param {Record<string, any>} cuerpo
   * @param {ReturnType<typeof pagosParaApi>} pagos
   */
  async function guardarEnElEquipo(cuerpo, pagos) {
    // Lo que descontó cada promoción, para el comprobante.
    const descuentos = Object.fromEntries(
      [...conPromociones.value.descuentos].map(([lineaId, parte]) => [
        lineaId,
        { descuento: montoComoTexto(parte.descuento), promocion: parte.promocion.nombre },
      ]),
    );
    const venta = await cajaSinConexion.guardarVenta(cuerpo, lineas.value, descuentos);
    ventaNueva();
    sonidos.cobroRegistrado();
    return {
      pedido: null,
      /** La venta guardada, para imprimir su comprobante. */
      venta,
      cambio: cambioDeLosPagos(pagos),
      advertencias: [],
      repetida: false,
      sinConexion: true,
    };
  }

  /**
   * Trae los productos de la venta como están ahora y pone sus precios al día.
   * @returns {Promise<{ nombre: string, antes: string, ahora: string }[]>} Los que cambiaron.
   */
  async function actualizarLosPrecios() {
    recordados.clear();
    const ids = [...new Set(lineas.value.map((linea) => linea.productoId))];
    const productos = [];
    for (let inicio = 0; inicio < ids.length; inicio += CONSULTAS_A_LA_VEZ) {
      const grupo = ids.slice(inicio, inicio + CONSULTAS_A_LA_VEZ);
      productos.push(
        ...(await Promise.all(
          grupo.map((id) =>
            useApi()
              .get(`/productos/${id}`)
              .catch(() => null),
          ),
        )),
      );
    }
    const { lineas: actualizadas, cambiaron } = actualizarPrecios(
      lineas.value,
      productos.filter(Boolean),
    );
    guardada.value.lineas = actualizadas;
    return cambiaron;
  }

  return {
    lineas,
    enEspera,
    uuidVenta,
    total,
    ahorro,
    descuentos,
    promocionesDeHoy,
    articulos,
    vacia,
    cantidadPendiente,
    lineaElegidaId,
    preciosQueCambiaron,
    teclasRapidas,
    estadoTeclas,
    prepararParaElNegocio,
    escanear,
    agregarElegido,
    agregarProducto,
    cargarTeclasRapidas,
    cargarPromociones,
    totalDe,
    cambiarCantidad,
    quitarLinea,
    moverEleccion,
    ventaNueva,
    autorizar,
    ponerEnEspera,
    recuperarDeEspera,
    descartarDeEspera,
    cobrar,
    actualizarLosPrecios,
  };
});

/** @param {any} producto */
function noDisponible(producto) {
  return `${producto.nombre} no está disponible para la venta.`;
}
