<!--
  Un producto en la lista de Etiquetas: su nombre, el precio que dirá la etiqueta (con la
  promoción de hoy, si tiene), cuántas copias y el botón para quitarlo.
-->
<script setup>
defineProps({
  datos: {
    type: /** @type {import('vue').PropType<import('~/utils/etiquetas.js').DatosDeEtiqueta>} */ (
      Object
    ),
    required: true,
  },
});

const copias = defineModel('copias', { type: Number, required: true });
const emit = defineEmits({ quitar: () => true });

/** @param {number} paso */
function cambiar(paso) {
  copias.value = Math.min(Math.max(copias.value + paso, 1), MAXIMO_COPIAS);
}
</script>

<template>
  <div class="flex items-center gap-3 px-4 py-3">
    <div class="min-w-0 flex-1">
      <p class="truncate font-semibold text-highlighted">{{ datos.nombre }}</p>
      <p class="cifra flex flex-wrap items-center gap-x-2 text-sm text-muted">
        <span> {{ datos.precio }}{{ datos.porUnidad ? ` ${datos.porUnidad}` : '' }} </span>
        <span v-if="datos.antes" class="line-through">{{ datos.antes }}</span>
        <UBadge
          v-if="datos.promocion"
          color="success"
          variant="subtle"
          icon="i-lucide-tag"
          :label="datos.promocion.texto"
        />
      </p>
    </div>
    <div
      class="flex shrink-0 items-center gap-1"
      role="group"
      :aria-label="`Copias de ${datos.nombre}`"
    >
      <UButton
        icon="i-lucide-minus"
        color="neutral"
        variant="soft"
        :aria-label="`Una copia menos de ${datos.nombre}`"
        :disabled="copias <= 1"
        @click="cambiar(-1)"
      />
      <span class="cifra w-8 text-center font-bold text-highlighted">{{ copias }}</span>
      <UButton
        icon="i-lucide-plus"
        color="neutral"
        variant="soft"
        :aria-label="`Una copia más de ${datos.nombre}`"
        :disabled="copias >= MAXIMO_COPIAS"
        @click="cambiar(1)"
      />
    </div>
    <UButton
      icon="i-lucide-trash-2"
      color="error"
      variant="ghost"
      :aria-label="`Quitar ${datos.nombre} de la lista`"
      @click="emit('quitar')"
    />
  </div>
</template>
