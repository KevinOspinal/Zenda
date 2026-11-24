<!--
  El total de la venta de la caja rápida, en grande, con lo que se hace con ella: cobrar (F12),
  buscar por nombre (F2), ventas en espera (F8) y cancelar la venta (F9). Cada botón muestra su
  tecla: con la práctica, la caja se maneja sin soltar el teclado.
-->
<script setup>
defineProps({
  bloqueada: { type: Boolean, default: false },
});

const emit = defineEmits({
  cobrar: () => true,
  buscar: () => true,
  enEspera: () => true,
  cancelar: () => true,
});

const ventaRapida = useVentaRapidaStore();
</script>

<template>
  <section class="space-y-3 rounded-2xl bg-default p-4 ring-1 ring-default" aria-label="Total">
    <div class="text-center">
      <p class="text-sm font-medium text-muted">
        Total · {{ ventaRapida.articulos }}
        {{ ventaRapida.articulos === 1 ? 'artículo' : 'artículos' }}
      </p>
      <CifraAnimada
        :valor="ventaRapida.total"
        class="text-5xl font-bold tracking-tight text-highlighted xl:text-6xl"
      />
      <p
        v-if="ventaRapida.ahorro.greaterThan(0)"
        class="mt-1 flex items-center justify-center gap-1.5 text-sm font-semibold text-success"
      >
        <UIcon name="i-lucide-tag" class="size-4" />
        <span class="cifra">Se ahorra {{ formatearPesos(ventaRapida.ahorro) }}</span>
      </p>
    </div>

    <UButton
      size="xl"
      block
      icon="i-lucide-banknote"
      class="h-16 justify-center text-xl"
      :disabled="ventaRapida.vacia"
      @click="emit('cobrar')"
    >
      Cobrar
      <UKbd value="F12" size="lg" class="ms-2" />
    </UButton>

    <div class="grid grid-cols-3 gap-2">
      <UButton
        color="neutral"
        variant="soft"
        size="lg"
        class="flex-col justify-center gap-1 py-2.5"
        :disabled="bloqueada"
        @click="emit('buscar')"
      >
        <UIcon name="i-lucide-search" class="size-5" />
        <span class="text-xs">Buscar <UKbd value="F2" size="sm" /></span>
      </UButton>
      <UButton
        color="neutral"
        variant="soft"
        size="lg"
        class="relative flex-col justify-center gap-1 py-2.5"
        :disabled="bloqueada"
        @click="emit('enEspera')"
      >
        <UIcon name="i-lucide-pause" class="size-5" />
        <span class="text-xs">En espera <UKbd value="F8" size="sm" /></span>
        <UBadge
          v-if="ventaRapida.enEspera.length"
          :label="String(ventaRapida.enEspera.length)"
          color="warning"
          size="sm"
          class="absolute -top-1.5 -right-1.5 rounded-full"
          :aria-label="`${ventaRapida.enEspera.length} en espera`"
        />
      </UButton>
      <UButton
        color="error"
        variant="soft"
        size="lg"
        class="flex-col justify-center gap-1 py-2.5"
        :disabled="ventaRapida.vacia || bloqueada"
        @click="emit('cancelar')"
      >
        <UIcon name="i-lucide-x" class="size-5" />
        <span class="text-xs">Cancelar <UKbd value="F9" size="sm" /></span>
      </UButton>
    </div>
  </section>
</template>
