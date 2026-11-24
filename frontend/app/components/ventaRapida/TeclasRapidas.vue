<!--
  Teclas rápidas de la caja: lo que se vende sin código de barras (el pan, los huevos sueltos).
  Se marcan en Productos con "Tecla rápida". Un toque lo agrega; si se vende por peso, se pesa.
-->
<script setup>
const ventaRapida = useVentaRapidaStore();

const emit = defineEmits({
  /** @param {any} _producto */
  elegir: (_producto) => true,
});
</script>

<template>
  <section class="space-y-2" aria-labelledby="teclas-titulo">
    <h2 id="teclas-titulo" class="text-sm font-semibold text-muted">Teclas rápidas</h2>

    <div v-if="ventaRapida.estadoTeclas === 'cargando'" class="grid grid-cols-3 gap-2">
      <USkeleton v-for="n in 6" :key="n" class="h-16 rounded-xl" />
    </div>
    <UAlert
      v-else-if="ventaRapida.estadoTeclas === 'error'"
      color="warning"
      variant="subtle"
      icon="i-lucide-wifi-off"
      title="No pudimos traer las teclas rápidas"
      :actions="[
        {
          label: 'Reintentar',
          icon: 'i-lucide-rotate-cw',
          onClick: ventaRapida.cargarTeclasRapidas,
        },
      ]"
    />
    <p
      v-else-if="!ventaRapida.teclasRapidas.length"
      class="rounded-xl bg-elevated/50 p-4 text-sm text-muted"
    >
      Aún no hay teclas rápidas. En Productos, marca "Tecla rápida" en lo que se vende sin código,
      como el pan.
    </p>
    <div v-else class="grid grid-cols-3 gap-2 xl:grid-cols-4">
      <button
        v-for="producto in ventaRapida.teclasRapidas"
        :key="producto.id"
        type="button"
        class="flex min-h-16 flex-col items-start justify-between gap-1 rounded-xl bg-elevated/60 p-2.5 text-left ring-1 ring-default transition hover:ring-primary active:scale-[0.97] motion-reduce:transition-none"
        @click="emit('elegir', producto)"
      >
        <span class="line-clamp-2 text-sm leading-tight font-semibold text-highlighted">
          {{ producto.nombre }}
        </span>
        <span class="cifra text-xs text-muted">
          {{ precioConUnidad(formatearPesos(producto.precio), producto.unidad) }}
        </span>
      </button>
    </div>
  </section>
</template>
