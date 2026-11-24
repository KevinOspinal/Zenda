<!--
  Un producto del conteo: su nombre y cuánto se contó (se puede corregir a mano). Lo que se
  pesa muestra la unidad. No muestra lo que dice el sistema: el conteo es a ciegas.
-->
<script setup>
const props = defineProps({
  linea: {
    type: /** @type {import('vue').PropType<import('~/utils/conteo.js').LineaDeConteo>} */ (Object),
    required: true,
  },
});

const emit = defineEmits({
  /** @param {string} _contado */
  cambiar: (_contado) => true,
  quitar: () => true,
});

const unidad = computed(() => datosDeUnidad(props.linea.unidad));
const problema = computed(() => (props.linea.contado ? problemaDeContado(props.linea) : null));
</script>

<template>
  <li class="flex items-start gap-3 px-4 py-3">
    <div class="min-w-0 flex-1 pt-2">
      <p class="truncate font-semibold text-highlighted">{{ linea.nombre }}</p>
      <p v-if="linea.marca" class="truncate text-xs text-muted">{{ linea.marca }}</p>
    </div>
    <UFormField
      :label="`Contado de ${linea.nombre}`"
      :error="problema ?? undefined"
      :ui="{ label: 'sr-only', error: 'text-right' }"
      class="w-32 shrink-0 sm:w-36"
    >
      <UInput
        :model-value="linea.contado"
        :inputmode="unidad.aGranel ? 'decimal' : 'numeric'"
        size="lg"
        class="w-full"
        :color="linea.contado ? 'primary' : 'warning'"
        :highlight="!linea.contado"
        placeholder="¿Cuántos?"
        :ui="{ base: 'cifra text-right', trailing: 'pointer-events-none' }"
        @update:model-value="(valor) => emit('cambiar', String(valor))"
      >
        <template #trailing>
          <span class="text-xs text-muted">{{ unidad.corta }}</span>
        </template>
      </UInput>
    </UFormField>
    <UButton
      icon="i-lucide-x"
      color="neutral"
      variant="ghost"
      class="mt-1 shrink-0"
      :aria-label="`Quitar ${linea.nombre} del conteo`"
      @click="emit('quitar')"
    />
  </li>
</template>
