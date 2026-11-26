<!--
  Anular una venta ya cobrada desde Últimos recibos (SuperZenda). Por ejemplo, si se cobró dos
  veces o el cliente devolvió toda la compra.
  - Explica qué pasa: se le devuelve al cliente lo que pagó, los productos vuelven al
    inventario y la venta sale del resumen de la caja.
  - Exige el motivo, que queda en la auditoría.
  - El supervisor, el administrador y el dueño la anulan ellos mismos. Un cajero necesita que
    uno de ellos la autorice con su PIN en esta misma caja (QuienAutoriza).
  Solo se puede mientras el turno en que se cobró siga abierto: eso lo revisa el servidor.
-->
<script setup>
const props = defineProps({
  /** El recibo de la venta, como viene en GET /recibos. */
  recibo: { type: /** @type {import('vue').PropType<any>} */ (Object), default: null },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });

const sesion = useSesionStore();
const recibos = useRecibosStore();
const toast = useToast();

const autorizaElMismo = computed(() => puede(sesion.rol, 'autorizarEnCaja'));

const MOTIVOS = Object.freeze([
  'Se cobró dos veces',
  'Error al cobrar',
  'El cliente devolvió la compra',
]);
const motivo = ref('');
const supervisorId = ref('');
const pin = ref('');
const enviando = ref(false);
const error = ref('');

// Cada vez que se abre, empieza limpio (quien autoriza se conserva: suele ser el mismo).
watch(abierto, (estaAbierto) => {
  if (!estaAbierto) return;
  motivo.value = '';
  pin.value = '';
  error.value = '';
});

const numero = computed(() => (props.recibo ? numeroDeRecibo(props.recibo.numero) : ''));
const metodos = computed(() =>
  props.recibo
    ? [...new Set(props.recibo.pedido.pagos.map((/** @type {any} */ pago) => pago.metodo))]
        .map((metodo) => METODOS_PAGO[/** @type {keyof typeof METODOS_PAGO} */ (metodo)].etiqueta)
        .join(' + ')
        .toLowerCase()
    : '',
);

const motivoValido = computed(() => motivo.value.trim().length >= 3);
const puedeEnviar = computed(
  () =>
    motivoValido.value &&
    (autorizaElMismo.value || (Boolean(supervisorId.value) && pin.value.length >= 4)),
);

async function anular() {
  if (!puedeEnviar.value || enviando.value) return;
  enviando.value = true;
  error.value = '';
  try {
    await recibos.anular(
      props.recibo.pedidoId,
      motivo.value.trim(),
      autorizaElMismo.value ? undefined : { supervisorId: supervisorId.value, pin: pin.value },
    );
    toast.add({
      title: `Venta del recibo No. ${numero.value} anulada`,
      description: `Devuélvele al cliente ${formatearPesos(props.recibo.pedido.total)}.`,
      icon: 'i-lucide-ban',
      color: 'error',
    });
    abierto.value = false;
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    pin.value = '';
  } finally {
    enviando.value = false;
  }
}
</script>

<template>
  <UModal
    v-model:open="abierto"
    :title="`¿Anular la venta del recibo No. ${numero}?`"
    :dismissible="!enviando"
  >
    <template #body>
      <div v-if="recibo" class="space-y-5">
        <div class="rounded-xl bg-elevated/60 p-4 ring-1 ring-default">
          <p class="flex items-baseline justify-between gap-3">
            <span class="font-medium text-highlighted">Devuélvele al cliente</span>
            <span class="cifra text-xl font-bold text-highlighted">
              {{ formatearPesos(recibo.pedido.total) }}
            </span>
          </p>
          <p class="mt-1 text-sm text-muted">
            Pagó en {{ metodos }} · {{ fechaRelativa(recibo.emitidoEn) }}
          </p>
        </div>

        <p class="text-sm text-muted">
          Los productos vuelven al inventario y la venta sale del resumen de la caja. Queda en la
          auditoría{{ autorizaElMismo ? ' a tu nombre' : ', con quién la autorizó' }}.
        </p>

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
          @listo="anular"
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
        <UButton
          color="neutral"
          variant="ghost"
          size="xl"
          label="Volver"
          :disabled="enviando"
          @click="abierto = false"
        />
        <UButton
          color="error"
          size="xl"
          :icon="autorizaElMismo ? 'i-lucide-ban' : 'i-lucide-shield-check'"
          :label="autorizaElMismo ? 'Anular venta' : 'Autorizar · anular venta'"
          :loading="enviando"
          :disabled="!puedeEnviar"
          @click="anular"
        />
      </div>
    </template>
  </UModal>
</template>
