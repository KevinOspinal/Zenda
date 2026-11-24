<!--
  La caja rápida de SuperZenda: escanear, ver la venta y cobrar, todo desde el teclado.
  - A la izquierda, el campo de escaneo (siempre con el foco) y las líneas de la venta.
  - A la derecha, el total, las acciones y las teclas rápidas.
  Atajos: F2 buscar por nombre, F8 ventas en espera, F9 cancelar la venta, F12 cobrar; con el
  campo vacío, ↑ ↓ eligen la línea, + y − cambian su cantidad y Suprimir la quita.
  Quitar o bajar una cantidad y cancelar la venta los autoriza un supervisor con su PIN si quien
  vende es un cajero (AutorizarEnCaja). Sin caja abierta no se vende: se abre aquí mismo.
-->
<script setup>
const ventaRapida = useVentaRapidaStore();
const caja = useCajaStore();
const toast = useToast();

const campo = useTemplateRef('campo');
const aviso = ref(/** @type {{ tipo: 'exito' | 'error', texto: string } | null} */ (null));

const buscando = ref(false);
const pesando = ref(false);
const productoAPesar = ref(/** @type {any} */ (null));
const viendoEnEspera = ref(false);
const cobrando = ref(false);
const autorizando = ref(false);
/** Lo que se va a autorizar y qué se hace cuando se autorice. */
const pendiente = ref(
  /** @type {{ accion: 'quitar_producto' | 'cancelar_venta', productos: { productoId: string,
   *   cantidad: string }[], descripcion: string, hacer: () => void }} */ ({
    accion: 'quitar_producto',
    productos: [],
    descripcion: '',
    hacer: () => {},
  }),
);

const algunaVentanaAbierta = computed(
  () =>
    buscando.value || pesando.value || viendoEnEspera.value || cobrando.value || autorizando.value,
);
// Al cerrar cualquier ventana, el foco vuelve al campo de escaneo.
watch(algunaVentanaAbierta, (abierta) => {
  if (!abierta) campo.value?.enfocar();
});

onMounted(() => {
  ventaRapida.prepararParaElNegocio();
  ventaRapida.cargarTeclasRapidas();
  caja.cargarTurno();
});

// ───────────────────────────── Agregar ─────────────────────────────

/** @param {string} texto */
async function escanear(texto) {
  mostrarResultado(await ventaRapida.escanear(texto));
}

/** @param {any} producto De una tecla rápida o de la búsqueda. */
function elegir(producto) {
  mostrarResultado(ventaRapida.agregarElegido(producto));
  campo.value?.enfocar();
}

/** @param {string} cantidad */
function alPesar(cantidad) {
  mostrarResultado(ventaRapida.agregarProducto(productoAPesar.value, { cantidad, pesado: true }));
}

/** @param {import('~/stores/ventaRapida.js').ResultadoEscaneo} resultado */
function mostrarResultado(resultado) {
  if (resultado.tipo === 'agregado') {
    aviso.value = { tipo: 'exito', texto: resultado.producto.nombre };
  } else if (resultado.tipo === 'error') {
    aviso.value = { tipo: 'error', texto: resultado.mensaje };
  } else if (resultado.tipo === 'cantidad') {
    aviso.value = {
      tipo: 'exito',
      texto: `× ${formatearCantidad(resultado.cantidad)}: escanea o elige el producto`,
    };
  } else {
    productoAPesar.value = resultado.producto;
    pesando.value = true;
  }
}

// ───────────────────────────── Quitar y cancelar (con autorización) ─────────────────────────────

/**
 * Pide la autorización y, si se da, hace el cambio.
 * @param {typeof pendiente.value} accion
 */
function pedirAutorizacion(accion) {
  if (ventaRapida.cobroEnDuda) return avisarCobroEnDuda();
  pendiente.value = accion;
  autorizando.value = true;
}

/** @param {string} id */
function lineaPorId(id) {
  return ventaRapida.lineas.find((linea) => linea.id === id);
}

/** @param {string} id */
function sumar(id) {
  const linea = lineaPorId(id);
  if (!linea || linea.pesado || datosDeUnidad(linea.unidad).aGranel) return;
  const problema = ventaRapida.cambiarCantidad(id, aDecimal(linea.cantidad).plus(1).toString());
  if (problema) aviso.value = { tipo: 'error', texto: problema };
}

/** @param {string} id */
function restar(id) {
  const linea = lineaPorId(id);
  if (!linea) return;
  // Lo pesado no se baja de a una unidad: se quita la línea.
  const sePesa = linea.pesado || datosDeUnidad(linea.unidad).aGranel;
  if (sePesa || aDecimal(linea.cantidad).lessThanOrEqualTo(1)) return quitar(id);
  pedirAutorizacion({
    accion: 'quitar_producto',
    productos: [{ productoId: linea.productoId, cantidad: '1' }],
    descripcion: `Quitar 1 × ${linea.nombre}`,
    hacer: () => ventaRapida.cambiarCantidad(id, aDecimal(linea.cantidad).minus(1).toString()),
  });
}

/** @param {string} id */
function quitar(id) {
  const linea = lineaPorId(id);
  if (!linea) return;
  pedirAutorizacion({
    accion: 'quitar_producto',
    productos: [{ productoId: linea.productoId, cantidad: linea.cantidad }],
    descripcion: `Quitar ${formatearExistencias(linea.cantidad, linea.unidad)} de ${linea.nombre} · ${formatearPesos(subtotalDeLinea(linea))}`,
    hacer: () => ventaRapida.quitarLinea(id),
  });
}

function cancelarVenta() {
  if (ventaRapida.vacia) return;
  pedirAutorizacion({
    accion: 'cancelar_venta',
    productos: itemsParaApi(ventaRapida.lineas),
    descripcion: `Cancelar la venta de ${ventaRapida.articulos} artículos · ${formatearPesos(ventaRapida.total)}`,
    hacer: () => ventaRapida.ventaNueva(),
  });
}

/** @param {import('~/utils/ventaRapida.js').VentaEnEspera} venta */
function descartarEnEspera(venta) {
  viendoEnEspera.value = false;
  pedirAutorizacion({
    accion: 'cancelar_venta',
    productos: itemsParaApi(venta.lineas),
    descripcion: `Descartar la venta en espera · ${formatearPesos(totalDeVenta(venta.lineas))}`,
    hacer: () => ventaRapida.descartarDeEspera(venta.uuidVenta),
  });
}

/** @param {{ nombre: string }} autorizadoPor */
function alAutorizar(autorizadoPor) {
  pendiente.value.hacer();
  aviso.value = { tipo: 'exito', texto: `Autorizó ${autorizadoPor.nombre}` };
}

function avisarCobroEnDuda() {
  toast.add({
    title: 'No sabemos si el último cobro llegó',
    description: 'Abre Cobrar y confirma de nuevo: lo revisamos antes de seguir.',
    icon: 'i-lucide-wifi-off',
    color: 'warning',
  });
}

// ───────────────────────────── Teclado ─────────────────────────────

/** @param {() => void} accion */
function siNoHayVentana(accion) {
  return { usingInput: true, handler: () => !algunaVentanaAbierta.value && accion() };
}
defineShortcuts({
  f2: siNoHayVentana(() =>
    ventaRapida.cobroEnDuda ? avisarCobroEnDuda() : (buscando.value = true),
  ),
  f8: siNoHayVentana(() => (viendoEnEspera.value = true)),
  f9: siNoHayVentana(cancelarVenta),
  f12: siNoHayVentana(() => (cobrando.value = !ventaRapida.vacia)),
});
</script>

<template>
  <div
    v-if="caja.estadoTurno === 'cargando' || caja.estadoTurno === 'sin_cargar'"
    class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]"
  >
    <USkeleton class="h-96 rounded-xl" />
    <USkeleton class="h-96 rounded-xl" />
  </div>
  <UEmpty
    v-else-if="caja.estadoTurno === 'error'"
    icon="i-lucide-wifi-off"
    title="No pudimos cargar la caja"
    :description="caja.errorTurno"
    :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: caja.cargarTurno }]"
  />
  <AbrirCaja v-else-if="!caja.turno" />

  <div
    v-else
    class="grid gap-4 lg:h-[calc(100dvh-8.5rem)] lg:grid-cols-[minmax(0,1fr)_22rem] xl:grid-cols-[minmax(0,1fr)_26rem]"
  >
    <!-- Escanear y la venta. -->
    <div class="flex min-h-0 flex-col gap-2">
      <CampoDeEscaneo
        ref="campo"
        :cantidad-pendiente="ventaRapida.cantidadPendiente"
        :aviso="aviso"
        @escaneado="escanear"
        @mover="ventaRapida.moverEleccion"
        @sumar="sumar(ventaRapida.lineaElegidaId)"
        @restar="restar(ventaRapida.lineaElegidaId)"
        @quitar="quitar(ventaRapida.lineaElegidaId)"
      />
      <UAlert
        v-if="ventaRapida.cobroEnDuda"
        color="warning"
        variant="subtle"
        icon="i-lucide-wifi-off"
        title="No sabemos si el último cobro llegó"
        description="No le cobres otra vez al cliente. Confirma el cobro de nuevo y lo revisamos primero."
        :actions="[{ label: 'Revisar el cobro', onClick: () => (cobrando = true) }]"
        role="alert"
      />
      <LineasDeLaVenta
        :lineas="ventaRapida.lineas"
        :elegida-id="ventaRapida.lineaElegidaId"
        :bloqueada="ventaRapida.cobroEnDuda"
        class="max-h-[60vh] flex-1 lg:max-h-none"
        @elegir="(id) => (ventaRapida.lineaElegidaId = id)"
        @sumar="sumar"
        @restar="restar"
        @quitar="quitar"
      />
    </div>

    <!-- Total, acciones y teclas rápidas. -->
    <div class="flex min-h-0 flex-col gap-4">
      <PanelDelTotal
        :bloqueada="ventaRapida.cobroEnDuda"
        @cobrar="cobrando = true"
        @buscar="buscando = true"
        @en-espera="viendoEnEspera = true"
        @cancelar="cancelarVenta"
      />
      <TeclasRapidas class="min-h-0 overflow-y-auto" @elegir="elegir" />
    </div>
  </div>

  <BuscarProducto v-model:abierto="buscando" @elegir="elegir" />
  <IngresarPeso v-model:abierto="pesando" :producto="productoAPesar" @pesado="alPesar" />
  <VentasEnEspera v-model:abierto="viendoEnEspera" @descartar="descartarEnEspera" />
  <AutorizarEnCaja
    v-model:abierto="autorizando"
    :accion="pendiente.accion"
    :productos="pendiente.productos"
    :descripcion="pendiente.descripcion"
    @autorizado="alAutorizar"
  />
  <CobroRapido v-model:abierto="cobrando" />
</template>
