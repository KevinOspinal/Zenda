<!--
  Registrar una merma: lo que se pierde de un producto (lo vencido, la botella que se rompió, la
  gaseosa del almuerzo del personal). Sale del inventario y queda en la auditoría con su valor
  al costo del producto. La causa se elige con botones grandes;
  "Otro" pide explicar qué pasó (el API también lo exige).
  Lo que se pesa admite decimales (0,750 kg); lo que va por unidades, no.
-->
<script setup>
const props = defineProps({
  /** Producto del inventario: { id, nombre, stock, unidad }. */
  producto: { type: /** @type {import('vue').PropType<any>} */ (Object), default: null },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });
const emit = defineEmits({
  /**
   * Se registró: lo que respondió el API, con el stock nuevo.
   * @param {{ productoId: string, nombre: string, stock: string }} _resultado
   */
  registrado: (_resultado) => true,
});

const cantidad = ref('');
const causa = ref(/** @type {import('~/utils/compras.js').CausaMerma} */ ('vencido'));
const nota = ref('');
const registrando = ref(false);
const error = ref('');

watch(
  abierto,
  (estaAbierto) => {
    if (!estaAbierto) return;
    cantidad.value = '';
    causa.value = 'vencido';
    nota.value = '';
    error.value = '';
  },
  { immediate: true },
);

const unidad = computed(() => datosDeUnidad(props.producto?.unidad));
const problemaCantidad = computed(() =>
  cantidad.value
    ? problemaDeCantidadComprada({ cantidad: cantidad.value, unidad: props.producto?.unidad })
    : null,
);
const faltaNota = computed(() => causa.value === 'otro' && !nota.value.trim());
const valido = computed(
  () => Boolean(cantidad.value) && !problemaCantidad.value && !faltaNota.value,
);
const stockNuevo = computed(() =>
  props.producto && valido.value
    ? aDecimal(props.producto.stock).minus(normalizarNumero(cantidad.value))
    : null,
);

async function registrar() {
  if (!valido.value) return;
  registrando.value = true;
  error.value = '';
  try {
    const resultado = await useApi().post('/inventario/mermas', {
      productoId: props.producto.id,
      cantidad: normalizarNumero(cantidad.value),
      causa: causa.value,
      ...(nota.value.trim() ? { nota: nota.value.trim() } : {}),
    });
    emit('registrado', resultado);
    abierto.value = false;
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  } finally {
    registrando.value = false;
  }
}
</script>

<template>
  <UModal
    v-model:open="abierto"
    :title="`Merma de ${producto?.nombre ?? ''}`"
    description="Lo que se pierde sale del inventario y queda en la auditoría con su valor."
  >
    <template #body>
      <form class="space-y-5" @submit.prevent="registrar">
        <fieldset class="space-y-2">
          <legend class="mb-2 text-sm font-medium text-highlighted">¿Qué pasó?</legend>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="(datos, clave) in CAUSAS_MERMA"
              :key="clave"
              type="button"
              class="flex min-h-16 items-center gap-3 rounded-xl p-3 text-left ring-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
              :class="
                causa === clave
                  ? 'bg-primary/10 ring-2 ring-primary'
                  : 'bg-default ring-default hover:ring-primary/50'
              "
              :aria-pressed="causa === clave"
              @click="causa = clave"
            >
              <UIcon
                :name="datos.icono"
                class="size-6 shrink-0"
                :class="causa === clave ? 'text-primary' : 'text-muted'"
              />
              <span class="min-w-0">
                <span class="block font-semibold text-highlighted">{{ datos.etiqueta }}</span>
                <span class="block truncate text-xs text-muted">{{ datos.ayuda }}</span>
              </span>
            </button>
          </div>
        </fieldset>

        <UFormField
          :label="unidad.aGranel ? `Cuánto se perdió (${unidad.corta})` : 'Unidades que se pierden'"
          :error="problemaCantidad ?? undefined"
          required
        >
          <UInput
            v-model="cantidad"
            :inputmode="unidad.aGranel ? 'decimal' : 'numeric'"
            size="xl"
            class="w-48"
            :placeholder="unidad.aGranel ? '0,750' : '1'"
            autofocus
            :ui="{ base: 'cifra' }"
          />
        </UFormField>

        <UFormField
          label="Nota"
          :required="causa === 'otro'"
          :hint="causa === 'otro' ? undefined : 'Opcional'"
        >
          <UInput
            v-model="nota"
            size="lg"
            class="w-full"
            maxlength="300"
            :placeholder="causa === 'otro' ? 'Explica qué pasó' : 'Por ejemplo: lote del martes'"
          />
        </UFormField>

        <p v-if="stockNuevo" class="cifra text-sm text-muted">
          Existencias: {{ formatearExistencias(producto.stock, producto.unidad) }} →
          <span
            class="font-bold"
            :class="stockNuevo.isNegative() ? 'text-error' : 'text-highlighted'"
          >
            {{ formatearExistencias(stockNuevo.toString(), producto.unidad) }}
          </span>
        </p>
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="error"
          role="alert"
        />
        <!-- Enter en un campo envía el formulario. -->
        <button type="submit" class="hidden" tabindex="-1" aria-hidden="true" />
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          size="lg"
          label="Cancelar"
          @click="abierto = false"
        />
        <UButton
          size="lg"
          icon="i-lucide-trash-2"
          label="Registrar merma"
          :loading="registrando"
          :disabled="!valido"
          @click="registrar"
        />
      </div>
    </template>
  </UModal>
</template>
