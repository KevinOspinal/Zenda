<!--
  Cobrar la venta de la caja rápida (F12). Un solo paso: el total, el pago (efectivo con el
  cambio, tarjeta, transferencia o mixto) y Enter. La venta llega completa al API (POST /ventas).
  - Si la señal falla, el cobro se repite solo con el mismo uuid: el API no lo cobra dos veces.
    Si no hubo forma, la venta queda "en duda" y al confirmar de nuevo se revisa primero.
  - Si un precio cambió mientras se vendía, no se cobra otro valor sin avisar: se muestran los
    precios nuevos y el total nuevo, y se confirma de nuevo.
  - Al cobrar, el cambio en grande. Si este equipo lo tiene así (Perfil), el recibo se imprime
    solo. Enter empieza la venta siguiente.
-->
<script setup>
const abierto = defineModel('abierto', { type: Boolean, default: false });

const emit = defineEmits({
  /** Se cobró: la caja ya está lista para la venta siguiente. */
  cobrado: () => true,
});

const sesion = useSesionStore();
const ventaRapida = useVentaRapidaStore();
const preferencias = usePreferenciasStore();
const toast = useToast();
const { imprimir } = useImpresionDeRecibo();
const pantallaGrande = useMediaQuery('(min-width: 1024px)');
const botonSiguiente = useTemplateRef('botonSiguiente');

const pagos = ref(/** @type {import('~/utils/caja.js').PagoEnPantalla[]} */ ([]));
const cliente = ref(/** @type {any} */ (null));
const conClientes = computed(() => sesion.tiene('clientes'));
const cobrando = ref(false);
/** Reintentos del cobro por la señal (0: ninguno). */
const reintento = ref(0);
const error = ref('');
const resultado = ref(
  /** @type {{ pedido: any, cambio: string, advertencias: any[], repetida: boolean } | null} */ (
    null
  ),
);

/**
 * Al abrir, el foco va a "¿Con cuánto paga?": se escribe el billete y Enter cobra.
 * @param {Event} evento
 */
function enfocarElPago(evento) {
  evento.preventDefault();
  nextTick(() => document.querySelector('#cobro-rapido input')?.focus());
}

watch(abierto, (estaAbierto) => {
  if (!estaAbierto) return;
  error.value = '';
  resultado.value = null;
  reintento.value = 0;
  cliente.value = null;
  ventaRapida.preciosQueCambiaron = [];
  pagos.value = [
    { metodo: 'efectivo', monto: montoComoTexto(ventaRapida.total), recibido: '', referencia: '' },
  ];
});

const estado = computed(() =>
  estadoDelCobro({ total: ventaRapida.total, propina: '0', pagos: pagos.value }),
);

// Con un solo pago, su monto sigue al total (cambia si se actualizaron los precios).
watch(
  () => ventaRapida.total.toString(),
  () => {
    const unico = pagos.value[0];
    if (pagos.value.length === 1 && unico && !resultado.value) {
      unico.monto = montoComoTexto(ventaRapida.total);
    }
  },
);

const puedeConfirmar = computed(
  () => !ventaRapida.vacia && estado.value.cuadra && pagos.value.every(recibidoAlcanza),
);

async function confirmar() {
  if (!puedeConfirmar.value || cobrando.value) return;
  cobrando.value = true;
  error.value = '';
  reintento.value = 0;
  try {
    const respuesta = await ventaRapida.cobrar(
      {
        pagos: pagosParaApi(pagos.value),
        ...(cliente.value ? { clienteId: cliente.value.id } : {}),
      },
      { alReintentar: (numero) => (reintento.value = numero) },
    );
    resultado.value = respuesta;
    // Enter empieza la venta siguiente.
    nextTick(() => botonSiguiente.value?.$el?.focus());
    avisarInventario(respuesta.advertencias);
    emit('cobrado');
    // El recibo sale solo si este equipo lo tiene así (y no si la venta ya se había cobrado).
    if (preferencias.imprimirAlCobrar && respuesta.pedido.recibo && !respuesta.repetida) {
      imprimir(respuesta.pedido).catch(() => {});
    }
  } catch (fallo) {
    error.value = mensajeDelFallo(fallo);
  } finally {
    cobrando.value = false;
    reintento.value = 0;
  }
}

/** @param {unknown} fallo */
function mensajeDelFallo(fallo) {
  if (esFallaPasajera(fallo)) {
    return (
      'Sin señal: no sabemos si el cobro llegó. No le cobres otra vez al cliente: toca ' +
      'Confirmar cuando vuelva la señal y lo revisamos primero.'
    );
  }
  if (fallo instanceof ErrorApi && fallo.codigo === 'TOTAL_CAMBIO') {
    return `${fallo.mensajeTecnico ?? fallo.message}.`;
  }
  return fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
}

/** @param {{ nombre: string, stock: string }[]} advertencias */
function avisarInventario(advertencias = []) {
  for (const advertencia of advertencias) {
    toast.add({
      title: `Revisa el inventario de ${advertencia.nombre}`,
      description: `Quedó en ${formatearCantidad(advertencia.stock)}.`,
      icon: 'i-lucide-package',
      color: 'warning',
    });
  }
}
</script>

<template>
  <UModal
    v-model:open="abierto"
    :title="resultado ? (resultado.repetida ? 'Ya quedó cobrada' : 'Venta cobrada') : 'Cobrar'"
    :fullscreen="!pantallaGrande"
    :dismissible="!cobrando"
    :content="{ onOpenAutoFocus: enfocarElPago }"
    :ui="{ content: 'lg:max-w-2xl' }"
  >
    <template #body>
      <div v-if="resultado">
        <UAlert
          v-if="resultado.repetida"
          color="info"
          variant="subtle"
          icon="i-lucide-shield-check"
          title="Esta venta ya estaba cobrada"
          description="El cobro anterior sí llegó. No le cobres otra vez al cliente."
          role="alert"
        />
        <CobroRegistrado :resultado="resultado" />
      </div>

      <form v-else id="cobro-rapido" class="space-y-6" @submit.prevent="confirmar">
        <div class="rounded-2xl bg-elevated/60 p-5 text-center ring-1 ring-default">
          <p class="text-sm font-medium text-muted">
            Total · {{ ventaRapida.articulos }} artículos
          </p>
          <CifraAnimada
            :valor="ventaRapida.total"
            class="text-5xl font-bold tracking-tight text-highlighted"
          />
        </div>

        <!-- Un precio cambió mientras se vendía: cuáles y cuánto quedó el total. -->
        <UAlert
          v-if="ventaRapida.preciosQueCambiaron.length"
          color="warning"
          variant="subtle"
          icon="i-lucide-tag"
          title="Cambiaron estos precios. Avísale al cliente y cobra de nuevo:"
          role="alert"
        >
          <template #description>
            <ul class="cifra mt-1 space-y-0.5">
              <li v-for="cambio in ventaRapida.preciosQueCambiaron" :key="cambio.nombre">
                {{ cambio.nombre }}: {{ formatearPesos(cambio.antes) }} →
                <strong>{{ formatearPesos(cambio.ahora) }}</strong>
              </li>
            </ul>
          </template>
        </UAlert>

        <PagosDelCobro v-model="pagos" :a-pagar="estado.aPagar" />

        <div class="space-y-2" aria-live="polite">
          <p class="cifra text-sm font-medium">
            <span v-if="estado.cuadra" class="text-success">✓ Los pagos cuadran</span>
            <span v-else-if="estado.sobrante.greaterThan(0)" class="text-error">
              Sobran {{ formatearPesos(estado.sobrante) }}: revisa los montos
            </span>
            <span v-else class="text-muted">Faltan {{ formatearPesos(estado.faltante) }}</span>
          </p>
          <p
            v-if="estado.cambio.greaterThan(0)"
            class="cifra rounded-xl bg-success/10 px-4 py-3 text-xl font-bold text-success"
          >
            Cambio: {{ formatearPesos(estado.cambio) }}
          </p>
        </div>

        <SelectorCliente v-if="conClientes" v-model="cliente" />
      </form>
    </template>

    <template #footer>
      <div class="w-full space-y-3">
        <UAlert
          v-if="error && !resultado"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="error"
          role="alert"
        />
        <p v-if="reintento" class="text-sm text-warning" aria-live="polite">
          <UIcon name="i-lucide-wifi-off" class="me-1 inline size-4 align-text-bottom" />
          Sin señal, intentando de nuevo…
        </p>
        <UButton
          v-if="resultado"
          ref="botonSiguiente"
          size="xl"
          block
          icon="i-lucide-scan-barcode"
          label="Siguiente venta"
          @click="abierto = false"
        />
        <UButton
          v-else
          type="submit"
          form="cobro-rapido"
          size="xl"
          block
          icon="i-lucide-check"
          :label="`Confirmar cobro · ${formatearPesos(estado.aPagar)}`"
          :loading="cobrando"
          :disabled="!puedeConfirmar"
        />
      </div>
    </template>
  </UModal>
</template>
