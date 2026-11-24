<!--
  Pesar en la caja: lo que se vende por peso y llegó sin etiqueta de la balanza (por ejemplo,
  una tecla rápida de "Tomate"). Se escribe lo que marca la balanza de la caja, en la unidad del
  producto, y se ve al instante cuánto vale.
-->
<script setup>
const props = defineProps({
  /** El producto a pesar, como lo manda el API. */
  producto: { type: Object, default: null },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });

const emit = defineEmits({
  /** @param {string} _cantidad Con punto decimal ("1.25"). */
  pesado: (_cantidad) => true,
});

const peso = ref('');
watch(abierto, (estaAbierto) => {
  if (estaAbierto) peso.value = '';
});

const unidad = computed(() => datosDeUnidad(props.producto?.unidad));
/** El peso con punto decimal (se puede escribir con coma). */
const cantidad = computed(() => peso.value.trim().replace(',', '.'));
const problema = computed(() =>
  cantidad.value === '' ? null : problemaDeCantidad(cantidad.value, props.producto?.unidad),
);
const valor = computed(() =>
  cantidad.value !== '' && !problema.value && props.producto
    ? subtotalDeLinea({ precio: props.producto.precio, cantidad: cantidad.value })
    : null,
);

function confirmar() {
  if (!valor.value) return;
  abierto.value = false;
  emit('pesado', cantidad.value);
}
</script>

<template>
  <UModal v-model:open="abierto" :title="`Pesar · ${producto?.nombre ?? ''}`">
    <template #body>
      <form v-if="producto" class="space-y-4" @submit.prevent="confirmar">
        <p class="cifra text-muted">
          {{ precioConUnidad(formatearPesos(producto.precio), producto.unidad) }}
        </p>
        <UFormField :label="`Peso en ${unidad.corta}`" :error="problema ?? undefined">
          <UInput
            v-model="peso"
            autofocus
            size="xl"
            inputmode="decimal"
            placeholder="Por ejemplo 1,25"
            autocomplete="off"
            class="w-full"
            :ui="{ base: 'h-14 text-2xl font-bold cifra', trailing: 'pe-4' }"
          >
            <template #trailing>
              <span class="text-lg text-muted">{{ unidad.corta }}</span>
            </template>
          </UInput>
        </UFormField>
        <div
          class="rounded-xl bg-elevated/60 p-4 text-center ring-1 ring-default"
          aria-live="polite"
        >
          <p class="text-sm text-muted">Vale</p>
          <p class="cifra text-3xl font-bold text-highlighted">
            {{ valor ? formatearPesos(valor) : '—' }}
          </p>
        </div>
        <UButton
          type="submit"
          size="xl"
          block
          icon="i-lucide-plus"
          label="Agregar a la venta"
          :disabled="!valor"
        />
      </form>
    </template>
  </UModal>
</template>
