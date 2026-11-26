<!--
  Devolver o cambiar productos de una venta cobrada, desde Últimos recibos (SuperZenda).
  1. Se elige qué devuelve y cuánto (nunca más de lo que compró) y si llegó dañado.
  2. Se ve cuánto se le devuelve: lo que pagó de verdad, con el descuento de la promoción
     repartido. Sale en efectivo del cajón; lo que pagó con puntos vuelve en puntos.
  3. Motivo y, si es un cambio, "Se lleva otros productos": lo devuelto queda como saldo a favor
     en la caja rápida y solo se cobra o se devuelve la diferencia (ver stores/cambio.js).
  4. Un cajero necesita que un supervisor, administrador o dueño lo autorice con su PIN.
  Al terminar se imprime el comprobante (abre el cajón). El servidor revisa todo otra vez: el
  plazo de 30 días, lo que queda por devolver y que alcance el efectivo del cajón.
-->
<script setup>
const props = defineProps({
  /** El recibo de la venta, como viene en GET /recibos. */
  recibo: { type: /** @type {import('vue').PropType<any>} */ (Object), default: null },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });

const sesion = useSesionStore();
const recibos = useRecibosStore();
const cambio = useCambioStore();
const { imprimir } = useImpresion();

const autorizaElMismo = computed(() => puede(sesion.rol, 'autorizarEnCaja'));
const MOTIVOS = Object.freeze(['Llegó dañado', 'Se equivocó de producto', 'Ya no lo quiere']);

/** cargando · listo · error */
const estado = ref('cargando');
const venta = ref(/** @type {any} */ (null));
const lineas = ref(/** @type {any[]} */ ([]));
const cantidades = ref(/** @type {Record<string, string>} */ ({}));
const danados = ref(/** @type {Record<string, boolean>} */ ({}));
const motivo = ref('');
const esCambio = ref(false);
const supervisorId = ref('');
const pin = ref('');
const enviando = ref(false);
const error = ref('');
const hecha = ref(/** @type {{ devolucion: any, repetida: boolean } | null} */ (null));
const imprimiendo = ref(false);
const comprobanteImpreso = ref(false);
/** Una por intento: si la respuesta se pierde y se reintenta, el dinero no sale dos veces. */
let claveIdempotencia = generarUuid();

const numero = computed(() => (props.recibo ? numeroDeRecibo(props.recibo.numero) : ''));

async function cargar() {
  estado.value = 'cargando';
  try {
    const datos = await recibos.paraDevolver(props.recibo.pedidoId);
    venta.value = datos.venta;
    lineas.value = datos.items;
    cantidades.value = Object.fromEntries(datos.items.map((/** @type {any} */ i) => [i.id, '0']));
    danados.value = {};
    estado.value = 'listo';
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    estado.value = 'error';
  }
}

// Cada vez que se abre, empieza limpio (quien autoriza se conserva: suele ser el mismo).
watch(
  abierto,
  (estaAbierto) => {
    if (!estaAbierto || !props.recibo) return;
    motivo.value = '';
    esCambio.value = false;
    pin.value = '';
    error.value = '';
    hecha.value = null;
    comprobanteImpreso.value = false;
    claveIdempotencia = generarUuid();
    cargar();
  },
  { immediate: true },
);

const cuenta = computed(() =>
  venta.value
    ? cuentaDeLaDevolucion(venta.value, lineas.value, cantidades.value)
    : { valor: aDecimal(0), efectivo: aDecimal(0), enPuntos: aDecimal(0) },
);
const items = computed(() => itemsParaDevolver(cantidades.value, danados.value));
const puedeEnviar = computed(
  () =>
    items.value.length > 0 &&
    cuenta.value.valor.greaterThan(0) &&
    motivo.value.trim().length >= 3 &&
    (autorizaElMismo.value || (Boolean(supervisorId.value) && pin.value.length >= 4)),
);
const textoDelBoton = computed(() => {
  // El valor se ve apenas se elige algo para devolver.
  const valor = cuenta.value.valor.isZero() ? '' : formatearPesos(cuenta.value.valor);
  const accion = esCambio.value
    ? `Cambiar${valor ? ` · ${valor}` : ''}`
    : `Devolver${valor ? ` ${valor}` : ''}`;
  return autorizaElMismo.value ? accion : `Autorizar · ${accion.toLowerCase()}`;
});

async function devolver() {
  if (!puedeEnviar.value || enviando.value) return;
  enviando.value = true;
  error.value = '';
  try {
    hecha.value = await recibos.devolver({
      pedidoId: props.recibo.pedidoId,
      claveIdempotencia,
      motivo: motivo.value.trim(),
      esCambio: esCambio.value,
      items: items.value,
      ...(autorizaElMismo.value ? {} : { supervisorId: supervisorId.value, pin: pin.value }),
    });
    claveIdempotencia = generarUuid();
    // El saldo del cambio queda en la caja rápida apenas se registra: no se pierde si se cierra
    // esta ventana.
    if (hecha.value.devolucion.esCambio && !hecha.value.repetida) {
      cambio.empezar(hecha.value.devolucion);
    }
    if (!hecha.value.repetida) imprimirComprobante();
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    pin.value = '';
  } finally {
    enviando.value = false;
  }
}

/** El comprobante (el primero abre el cajón; los demás salen como copia). */
async function imprimirComprobante() {
  if (!hecha.value) return;
  imprimiendo.value = true;
  try {
    await imprimir({
      tipo: 'devolucion',
      devolucion: hecha.value.devolucion,
      copia: comprobanteImpreso.value,
    });
    comprobanteImpreso.value = true;
  } catch {
    // Sin impresora, la devolución igual quedó registrada.
  } finally {
    imprimiendo.value = false;
  }
}

function irALaCajaRapida() {
  abierto.value = false;
  navigateTo('/mostrador');
}

const titulo = computed(() => {
  if (hecha.value)
    return hecha.value.devolucion.esCambio ? 'Cambio registrado' : 'Devolución registrada';
  return `Devolver productos del recibo No. ${numero.value}`;
});
</script>

<template>
  <UModal
    v-model:open="abierto"
    :title="titulo"
    :dismissible="!enviando"
    :ui="{ content: 'sm:max-w-xl' }"
  >
    <template #body>
      <DevolucionHecha
        v-if="hecha"
        :devolucion="hecha.devolucion"
        :repetida="hecha.repetida"
        :imprimiendo="imprimiendo"
        @imprimir="imprimirComprobante"
      />

      <div v-else-if="estado === 'cargando'" class="space-y-2">
        <USkeleton v-for="n in 3" :key="n" class="h-24 rounded-xl" />
      </div>

      <UEmpty
        v-else-if="estado === 'error'"
        icon="i-lucide-wifi-off"
        title="No pudimos traer la venta"
        :description="error"
        :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cargar }]"
      />

      <UAlert
        v-else-if="venta?.noSePuede"
        color="warning"
        variant="subtle"
        icon="i-lucide-circle-alert"
        title="De esta venta no se puede devolver nada"
        :description="venta.noSePuede"
        role="alert"
      />

      <div v-else class="space-y-5">
        <p class="text-sm text-muted">
          Compra de {{ formatearPesos(venta.total) }} · {{ fechaRelativa(venta.cobradaEn)
          }}<template v-if="venta.cliente"> · {{ venta.cliente }}</template
          >. Se puede devolver hasta el {{ formatearFechaCorta(venta.devolverHasta) }}.
        </p>

        <ul class="space-y-2" aria-label="Productos de la venta">
          <LineaParaDevolver
            v-for="linea in lineas"
            :key="linea.id"
            v-model:cantidad="cantidades[linea.id]"
            v-model:danado="danados[linea.id]"
            :linea="linea"
            :deshabilitado="enviando"
          />
        </ul>

        <div class="rounded-xl bg-elevated/60 p-4 ring-1 ring-default" aria-live="polite">
          <p class="flex items-baseline justify-between gap-3">
            <span class="font-medium text-highlighted">
              {{ esCambio ? 'Queda a favor para el cambio' : 'Devuélvele en efectivo' }}
            </span>
            <span class="cifra text-xl font-bold text-highlighted">
              {{ formatearPesos(cuenta.efectivo) }}
            </span>
          </p>
          <p v-if="cuenta.enPuntos.greaterThan(0)" class="mt-1 text-sm text-muted">
            Y {{ formatearPesos(cuenta.enPuntos) }} que pagó con puntos vuelven en puntos.
          </p>
        </div>

        <USwitch
          v-model="esCambio"
          size="lg"
          label="Se lleva otros productos a cambio"
          description="Lo devuelto queda como saldo a favor en la caja rápida: solo cobras o devuelves la diferencia."
          :disabled="enviando"
        />

        <UFormField label="Motivo" required>
          <div class="mb-3 flex flex-wrap gap-2">
            <UButton
              v-for="sugerido in MOTIVOS"
              :key="sugerido"
              :label="sugerido"
              color="neutral"
              :variant="motivo === sugerido ? 'solid' : 'outline'"
              :disabled="enviando"
              @click="motivo = sugerido"
            />
          </div>
          <UInput
            v-model="motivo"
            size="xl"
            class="w-full"
            placeholder="Escribe el motivo"
            maxlength="300"
            :disabled="enviando"
          />
        </UFormField>

        <QuienAutoriza
          v-if="!autorizaElMismo"
          v-model:supervisor-id="supervisorId"
          v-model:pin="pin"
          :deshabilitado="enviando"
          :enfocar-pin="false"
          @listo="devolver"
        />

        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="error"
          role="alert"
        />
      </div>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <template v-if="hecha">
          <UButton
            v-if="hecha.devolucion.esCambio"
            size="xl"
            icon="i-lucide-scan-barcode"
            label="Ir a la caja rápida"
            @click="irALaCajaRapida"
          />
          <UButton v-else size="xl" label="Listo" @click="abierto = false" />
        </template>
        <template v-else>
          <UButton
            color="neutral"
            variant="ghost"
            size="xl"
            label="Volver"
            :disabled="enviando"
            @click="abierto = false"
          />
          <UButton
            v-if="estado === 'listo' && !venta?.noSePuede"
            size="xl"
            :icon="autorizaElMismo ? 'i-lucide-undo-2' : 'i-lucide-shield-check'"
            :label="textoDelBoton"
            :loading="enviando"
            :disabled="!puedeEnviar"
            @click="devolver"
          />
        </template>
      </div>
    </template>
  </UModal>
</template>
