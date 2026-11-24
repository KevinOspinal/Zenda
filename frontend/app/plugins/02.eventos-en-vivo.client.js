// @ts-check
// Eventos en vivo del backend → stores. Es el único lugar donde se escuchan los eventos de
// pedidos, mesas y caja, para que cada uno se atienda una sola vez en toda la app.
// También avisa cuando hay platos listos (sonido, vibración y aviso): en mesa, al mesero
// del pedido (o a todos los meseros, si lo tomó el dueño, el administrador o el cajero); en
// mostrador y domicilio, a la caja, que es quien los entrega. Los avisos no
// saturan: uno por mesa, que se actualiza, y el sonido como máximo una vez cada pocos
// segundos (utils/avisos.js). Y avisa a la cocina, cada cosa con su sonido, cuando llega una
// comanda nueva, cuando le agregan platos a una que ya tenía o cuando anulan una de su tablero.
// El domiciliario solo atiende sus entregas: cada cambio de un domicilio se le consulta al API,
// que solo le responde los suyos (ver stores/entregas.js).
// Cobrar y anular también mueven el inventario: si está a la vista, se vuelve a traer.
// Si el plan no trae los avisos al mesero, los platos listos en mesa no se avisan (la caja sí
// sigue recibiendo los de mostrador y domicilio). Cuando Zenda cambia el plan (negocio:plan),
// la navegación y las pantallas se ajustan solas, y al dueño se le dice qué cambió.
export default defineNuxtPlugin(() => {
  const socket = useTiempoReal();
  const sesion = useSesionStore();
  const mesas = useMesasStore();
  const pedidos = usePedidosStore();
  const caja = useCajaStore();
  const cajas = useCajasStore();
  const domicilios = useDomiciliosStore();
  const negocio = useNegocioStore();
  const entregas = useEntregasStore();
  const inventario = useInventarioStore();
  const preferencias = usePreferenciasStore();
  const sonidos = useSonidos();
  const toast = useToast();
  const router = useRouter();

  prepararAudioAlPrimerToque();

  /** Este dispositivo está mostrando la pantalla de la cocina. */
  const enLaCocina = () => router.currentRoute.value.path === '/cocina';
  /** Este dispositivo está atendiendo la caja o el mostrador. */
  const enLaCaja = () =>
    ['/caja', '/mostrador'].some((ruta) => router.currentRoute.value.path.startsWith(ruta));

  /** Título del aviso de un plato listo, según quién lo entrega. */
  const TITULO_LISTO = Object.freeze({
    mesa: '¡Listo para llevar!',
    mostrador: '¡Listo para entregar!',
    domicilio: '¡Listo para salir!',
  });

  const agrupador = crearAgrupadorDeAvisos();

  /**
   * Avisa que hay platos listos a quien los entrega: en mesa, al mesero del pedido (o a todos
   * los meseros, si lo tomó el dueño, el administrador o el cajero); en mostrador y domicilio,
   * a la caja (si está atendiendo la caja o el mostrador).
   * Un solo aviso por pedido: si ya está en pantalla, se actualiza en lugar de sumar otro.
   * @param {{ pedidoId: string, mesa: { id: string, nombre: string } | null,
   *   productos: string[] }} datos
   */
  function avisarPlatosListos({ pedidoId, mesa, productos }) {
    if (mesa) mesas.resaltar(mesa.id);
    // También si el pedido ya se cobró: el cliente pudo pagar antes de que saliera el plato.
    const pedido = pedidos.buscar(pedidoId);
    // La cocina no se avisa a sí misma.
    if (!pedido || enLaCocina() || !productos.length) return;
    const tipo = tipoDelPedido(pedido);
    if (tipo === 'mesa' && !sesion.tiene('avisos_mesero')) return;
    const leToca =
      tipo === 'mesa'
        ? pedido.meseroId === sesion.usuario?.id ||
          (sesion.rol === 'mesero' && esDeTodosLosMeseros(pedido))
        : puede(sesion.rol, 'cobrar') && enLaCaja();
    if (!leToca) return;

    const { cantidad, sonar } = agrupador.registrar(pedidoId, productos.length);
    if (sonar) {
      sonidos.platoListo();
      if (preferencias.vibracion) navigator.vibrate?.([40, 60, 40]);
    }
    toast.add({
      id: `listo-${pedidoId}`,
      title: TITULO_LISTO[tipo],
      description: textoDeAvisoListo(nombreDelPedido(pedido), cantidad, productos.at(-1) ?? ''),
      icon: 'i-lucide-bell-ring',
      color: 'info',
      duration: VENTANA_AVISO_MS,
      actions: [
        tipo === 'mesa'
          ? { label: 'Ver avisos', to: '/avisos', color: 'info', variant: 'outline' }
          : { label: 'Ir a la caja', to: '/caja', color: 'info', variant: 'outline' },
      ],
    });
  }

  /**
   * Si a un pedido ya no le quedan platos listos (se entregaron), su aviso sobra.
   * @param {string} pedidoId
   */
  function quitarAvisoSiYaSeEntrego(pedidoId) {
    const pedido = pedidos.buscar(pedidoId);
    if (pedido?.items?.some((/** @type {any} */ item) => item.estadoCocina === 'listo')) return;
    agrupador.olvidar(pedidoId);
    toast.remove(`listo-${pedidoId}`);
  }

  /** Tiempo que se ven los avisos de la cocina: hay que alcanzar a leerlos de lejos. */
  const DURACION_AVISO_COCINA_MS = 10_000;

  /**
   * En la cocina: a una comanda que ya estaba en la cocina le agregaron platos. Suena distinto
   * a una comanda nueva y dice qué llegó, para que no pase desapercibido.
   * Se compara con el pedido que tenía este dispositivo, antes de traer el nuevo.
   * @param {{ id: string, items?: { id: string, producto: string, cantidad: string }[] }} datos
   */
  function avisarPlatosAgregados(datos) {
    if (!enLaCocina()) return;
    const anterior = pedidos.buscar(datos.id);
    const nuevos = platosAgregadosALaComanda(anterior, datos);
    if (!nuevos.length) return;
    sonidos.comandaActualizada();
    toast.add({
      id: `agregados-${datos.id}`,
      title: `Más para ${nombreDelPedido(anterior)}`,
      description: listaDePlatos(nuevos),
      icon: 'i-lucide-list-plus',
      color: 'warning',
      duration: DURACION_AVISO_COCINA_MS,
    });
  }

  /**
   * En la cocina: anularon un pedido que estaba en el tablero. Sale del tablero; suena y se
   * avisa para que no lo sigan preparando.
   * @param {{ id: string }} datos
   */
  function avisarAnuladoEnLaCocina(datos) {
    if (!enLaCocina()) return;
    const pedido = pedidos.buscar(datos.id);
    if (!pedido || !estaEnElTablero(pedido)) return;
    sonidos.pedidoAnulado();
    toast.add({
      title: 'Pedido anulado',
      description: `${nombreDelPedido(pedido)}: ya no hay que prepararlo.`,
      icon: 'i-lucide-ban',
      color: 'error',
      duration: DURACION_AVISO_COCINA_MS,
    });
  }

  /**
   * Zenda cambió el plan del negocio: se pone al día la sesión (navegación, pantallas y aviso
   * del plan) y los datos del negocio. Al dueño se le dice qué módulos cambiaron; Zenda no lo
   * necesita, porque fue quien los cambió.
   * @param {import('~/stores/sesion.js').PlanDelNegocio} plan
   */
  function alCambiarPlan(plan) {
    const antes = sesion.modulos ?? plan.modulos;
    sesion.actualizarPlan(plan);
    negocio.alCambiarPlan(plan);
    if (!puede(sesion.rol, 'verSuscripcion') || sesion.rol === 'administrador_zenda') return;
    const descripcion = textoDeCambiosDeModulos(cambiosDeModulos(antes, plan.modulos));
    if (!descripcion) return;
    toast.add({
      id: 'plan-del-negocio',
      title: 'Tu plan de Zenda cambió',
      description: descripcion,
      icon: 'i-lucide-sparkles',
      color: 'primary',
    });
  }

  /** El dispositivo es de un domiciliario: solo le importan sus entregas. */
  const esDomiciliario = () => sesion.rol === 'domiciliario';

  /**
   * Un pedido cambió: se actualizan los pedidos activos y, si es domicilio, la lista de la caja
   * (o las entregas del domiciliario).
   * @param {{ id: string, tipo?: string }} datos
   */
  function alCambiarPedido(datos) {
    if (esDomiciliario()) {
      if (datos.tipo === 'domicilio') entregas.alCambiarPedido(datos);
      return;
    }
    pedidos.alCambiarPedido(datos);
    if (datos.tipo === 'domicilio') domicilios.alCambiarPedido(datos);
  }

  const E = EVENTOS_EN_VIVO;

  socket.on(E.MESA_ESTADO, (datos) => mesas.alCambiarEstado(datos));
  socket.on(E.CAJA_ABIERTA, (datos) => {
    caja.alAbrirse(datos);
    cajas.alCambiarTurnos();
  });
  socket.on(E.CAJA_CERRADA, (datos) => {
    caja.alCerrarse(datos);
    cajas.alCambiarTurnos();
  });
  socket.on(E.NEGOCIO_PLAN, alCambiarPlan);

  socket.on(E.PEDIDO_CREADO, alCambiarPedido);
  socket.on(E.PEDIDO_ACTUALIZADO, (datos) => {
    avisarPlatosAgregados(datos);
    alCambiarPedido(datos);
    if (datos.mesa) mesas.resaltar(datos.mesa.id);
  });
  socket.on(E.PEDIDO_ENVIADO_A_COCINA, (datos) => {
    alCambiarPedido(datos);
    if (enLaCocina()) sonidos.comandaNueva();
  });
  socket.on(E.ITEM_ESTADO_COCINA, (datos) => {
    pedidos.alCambiarEstadoCocina(datos);
    domicilios.alCambiarEstadoCocina(datos);
    if (datos.estadoCocina === 'listo') {
      avisarPlatosListos({ ...datos, productos: [datos.producto] });
    }
    if (datos.estadoCocina === 'entregado') quitarAvisoSiYaSeEntrego(datos.pedidoId);
  });
  socket.on(E.PEDIDO_ESTADO_COCINA, (datos) => {
    pedidos.alCambiarEstadoCocinaDelPedido(datos);
    domicilios.alCambiarEstadoCocinaDelPedido(datos);
    if (datos.estadoCocina === 'listo') {
      avisarPlatosListos({
        pedidoId: datos.pedidoId,
        mesa: datos.mesa,
        productos: datos.items.map((/** @type {any} */ item) => item.producto),
      });
    }
    if (datos.estadoCocina === 'entregado') quitarAvisoSiYaSeEntrego(datos.pedidoId);
  });
  socket.on(E.PEDIDO_PAGADO, (datos) => {
    if (esDomiciliario()) return alCambiarPedido(datos);
    pedidos.alCerrarPedido(datos);
    caja.alCambiarVentas();
    inventario.alCambiarVentas(); // cobrar descuenta del inventario
    if (datos.tipo === 'domicilio') domicilios.alCambiarPedido(datos);
  });
  socket.on(E.PEDIDO_ANULADO, (datos) => {
    if (esDomiciliario()) return alCambiarPedido(datos);
    avisarAnuladoEnLaCocina(datos);
    pedidos.alCerrarPedido(datos);
    caja.alCambiarVentas();
    inventario.alCambiarVentas(); // anular devuelve al inventario lo vendido
    if (datos.tipo === 'domicilio') domicilios.alCambiarPedido(datos);
  });

  // Al conectar (y al reconectar) se recarga lo necesario: mientras estuvo desconectado se
  // pudieron perder eventos. Los pedidos y la caja se cargan siempre, para que los avisos
  // del mesero funcionen desde que entra; las mesas y el inventario, solo si alguna pantalla
  // ya los usó.
  socket.on('connect', () => {
    if (!sesion.activa) return;
    // El domiciliario solo ve sus entregas: el API no le da los demás pedidos.
    if (esDomiciliario()) {
      entregas.cargar();
      return;
    }
    pedidos.cargarActivos();
    caja.cargarEstado();
    if (mesas.estadoCarga === 'listo') mesas.cargar();
    if (domicilios.estadoCarga === 'listo') domicilios.cargar();
    if (inventario.estadoCarga === 'listo') inventario.cargar({ conCarta: false });
  });
});
