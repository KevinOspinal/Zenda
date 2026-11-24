<!--
  La caja rápida de SuperZenda: escanear, ver la venta y cobrar, todo desde el teclado.
  - A la izquierda, el campo de escaneo (siempre con el foco) y las líneas de la venta.
  - A la derecha, el total, las acciones y las teclas rápidas.
  Atajos: F2 buscar por nombre, F8 ventas en espera, F9 cancelar la venta, F12 cobrar; con el
  campo vacío, ↑ ↓ eligen la línea, + y − cambian su cantidad y Suprimir la quita.
  Quitar o bajar una cantidad y cancelar la venta los autoriza un supervisor con su PIN si quien
  vende es un cajero (AutorizarEnCaja). Sin caja abierta no se vende: se abre aquí mismo.
  Todo es de la caja de este equipo (CajaDelEquipo): su nombre se ve arriba del total, con el
  menú de efectivo (retiro, egreso, abrir el cajón y, con fiado, recibir un abono).
-->
<script setup>
const ventaRapida = useVentaRapidaStore();
const caja = useCajaStore();
const sesion = useSesionStore();
const toast = useToast();

const campo = useTemplateRef('campo');
const aviso = ref(/** @type {{ tipo: 'exito' | 'error', texto: string } | null} */ (null));

const buscando = ref(false);
const pesando = ref(false);
const productoAPesar = ref(/** @type {any} */ (null));
const viendoEnEspera = ref(false);
const cobrando = ref(false);
const autorizando = ref(false);
const moviendo = ref(false);
const tipoMovimiento = ref(
  /** @type {import('~/utils/movimientosDeCaja.js').TipoMovimientoCaja} */ ('retiro'),
);
const recibiendoAbono = ref(false);
/** Menú de efectivo: retiro, egreso y abrir el cajón; aparte, el abono de fiado. */
const accionesDeEfectivo = computed(() => {
  const movimientos = /** @type {const} */ (['retiro', 'egreso', 'apertura_cajon']).map((tipo) => ({
    label: TIPOS_MOVIMIENTO_CAJA[tipo].titulo,
    icon: TIPOS_MOVIMIENTO_CAJA[tipo].icono,
    onSelect: () => {
      tipoMovimiento.value = tipo;
      moviendo.value = true;
    },
  }));
  if (!sesion.tiene('clientes')) return [movimientos];
  const abono = {
    label: 'Recibir abono de fiado',
    icon: 'i-lucide-hand-coins',
    onSelect: () => (recibiendoAbono.value = true),
  };
  return [movimientos, [abono]];
});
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
    buscando.value ||
    pesando.value ||
    viendoEnEspera.value ||
    cobrando.value ||
    autorizando.value ||
    moviendo.value,
);
// Al cerrar cualquier ventana, el foco vuelve al campo de escaneo.
watch(algunaVentanaAbierta, (abierta) => {
  if (!abierta) campo.value?.enfocar();
});

// El turno de la caja lo carga CajaDelEquipo.
onMounted(() => {
  ventaRapida.prepararParaElNegocio();
  ventaRapida.cargarTeclasRapidas();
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
  <CajaDelEquipo>
    <template #cargando>
      <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <USkeleton class="h-96 rounded-xl" />
        <USkeleton class="h-96 rounded-xl" />
      </div>
    </template>

    <div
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

      <!-- La caja, el total, las acciones y las teclas rápidas. -->
      <div class="flex min-h-0 flex-col gap-4">
        <div class="flex items-center justify-between gap-2">
          <p class="flex min-w-0 items-center gap-2 text-sm">
            <UIcon name="i-lucide-calculator" class="size-4 shrink-0 text-primary" />
            <span class="truncate font-semibold text-highlighted">
              {{ caja.cajaDelEquipo?.nombre }}
            </span>
            <span v-if="caja.turno?.abiertoPor" class="truncate text-muted">
              · {{ caja.turno.abiertoPor.nombre }}
            </span>
          </p>
          <UDropdownMenu :items="accionesDeEfectivo" :content="{ align: 'end' }">
            <UButton
              color="neutral"
              variant="outline"
              icon="i-lucide-banknote"
              trailing-icon="i-lucide-chevron-down"
              label="Efectivo"
              :disabled="ventaRapida.cobroEnDuda"
            />
          </UDropdownMenu>
        </div>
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
  </CajaDelEquipo>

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
  <MovimientoDeCaja v-model:abierto="moviendo" :tipo="tipoMovimiento" />
  <RecibirAbono v-if="sesion.tiene('clientes')" v-model:abierto="recibiendoAbono" />
</template>
