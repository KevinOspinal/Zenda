<!--
  Un cliente en la lista de Puntos: su nombre y documento, cuántos puntos tiene y lo que valen al
  pagar. Tocarlo abre su historial.
-->
<script setup>
defineProps({
  cliente: {
    type: /** @type {import('vue').PropType<import('~/utils/puntos.js').ClienteConPuntos>} */ (
      Object
    ),
    required: true,
  },
});

const emit = defineEmits({ ver: () => true });
</script>

<template>
  <button
    type="button"
    class="flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition hover:bg-elevated/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
    @click="emit('ver')"
  >
    <span class="min-w-0">
      <span class="block truncate font-semibold text-highlighted">{{ cliente.nombre }}</span>
      <span class="block truncate text-sm text-muted">
        {{ cliente.tipoDocumento.toUpperCase() }} {{ cliente.numeroDocumento }}
      </span>
    </span>
    <span class="shrink-0 text-right">
      <span class="cifra block text-lg font-bold text-highlighted">
        {{ formatearPuntos(cliente.puntos) }}
      </span>
      <span v-if="cliente.valorEnPesos" class="cifra block text-sm text-muted">
        {{ formatearPesos(cliente.valorEnPesos) }}
      </span>
    </span>
  </button>
</template>
