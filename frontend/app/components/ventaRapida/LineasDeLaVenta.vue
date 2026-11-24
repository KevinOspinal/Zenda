<!--
  Las líneas de la venta de la caja rápida, de la primera a la última escaneada. La elegida (la
  última que cambió) se resalta y se mantiene a la vista: sobre ella actúan + − y Suprimir.
  Lo que se vende por unidades tiene − y +; lo pesado muestra su peso y solo se quita.
  En el celular cada línea ocupa dos renglones: el producto con su valor, y debajo la cantidad.
  Quitar o bajar una cantidad lo autoriza un supervisor (lo pide la pantalla, no esta lista).
-->
<script setup>
const props = defineProps({
  lineas: {
    type: /** @type {import('vue').PropType<import('~/utils/ventaRapida.js').LineaDeVenta[]>} */ (
      Array
    ),
    required: true,
  },
  elegidaId: { type: String, default: '' },
  bloqueada: { type: Boolean, default: false },
});

const emit = defineEmits({
  /** @param {string} _id */
  elegir: (_id) => true,
  /** @param {string} _id */
  sumar: (_id) => true,
  /** @param {string} _id */
  restar: (_id) => true,
  /** @param {string} _id */
  quitar: (_id) => true,
});

const contenedor = useTemplateRef('contenedor');

// La línea elegida siempre a la vista (la lista de una compra grande es larga).
watch(
  () => [props.elegidaId, props.lineas.length],
  () =>
    nextTick(() =>
      contenedor.value
        ?.querySelector(`[data-linea="${props.elegidaId}"]`)
        ?.scrollIntoView({ block: 'nearest' }),
    ),
);

/** @param {import('~/utils/ventaRapida.js').LineaDeVenta} linea */
function precioUnitario(linea) {
  return precioConUnidad(formatearPesos(linea.precio), linea.unidad);
}
</script>

<template>
  <div ref="contenedor" class="min-h-0 overflow-y-auto rounded-xl bg-default ring-1 ring-default">
    <UEmpty
      v-if="!lineas.length"
      icon="i-lucide-scan-barcode"
      title="Escanea el primer producto"
      description="O usa una tecla rápida, o busca por nombre con F2."
      class="py-16"
    />
    <ol v-else class="divide-y divide-default" aria-label="Productos de la venta">
      <li
        v-for="(linea, indice) in lineas"
        :key="linea.id"
        :data-linea="linea.id"
        class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-3 py-2.5 transition-colors sm:grid-cols-[1.5rem_minmax(0,1fr)_auto_7rem_auto] motion-reduce:transition-none"
        :class="linea.id === elegidaId ? 'bg-primary/8 ring-2 ring-primary ring-inset' : ''"
        :aria-current="linea.id === elegidaId ? 'true' : undefined"
        @click="emit('elegir', linea.id)"
      >
        <span class="hidden text-right text-xs text-dimmed tabular-nums sm:block">{{
          indice + 1
        }}</span>
        <div class="order-1 min-w-0 sm:order-none">
          <p class="truncate font-semibold text-highlighted">{{ linea.nombre }}</p>
          <p class="cifra truncate text-sm text-muted">
            <template v-if="linea.marca">{{ linea.marca }} · </template>{{ precioUnitario(linea) }}
          </p>
        </div>

        <!-- Cantidad: − y + por unidades; el peso, si se pesó. -->
        <div
          v-if="!linea.pesado && !datosDeUnidad(linea.unidad).aGranel"
          class="order-3 flex items-center gap-1 sm:order-none"
        >
          <UButton
            icon="i-lucide-minus"
            color="neutral"
            variant="soft"
            size="lg"
            :aria-label="`Quitar una unidad de ${linea.nombre}`"
            :disabled="bloqueada"
            @click.stop="emit('restar', linea.id)"
          />
          <span class="cifra w-10 text-center text-lg font-bold text-highlighted">
            {{ formatearCantidad(linea.cantidad) }}
          </span>
          <UButton
            icon="i-lucide-plus"
            color="neutral"
            variant="soft"
            size="lg"
            :aria-label="`Agregar una unidad de ${linea.nombre}`"
            :disabled="bloqueada"
            @click.stop="emit('sumar', linea.id)"
          />
        </div>
        <UBadge
          v-else
          color="neutral"
          variant="subtle"
          size="lg"
          icon="i-lucide-scale"
          :label="formatearExistencias(linea.cantidad, linea.unidad)"
          class="cifra order-3 justify-self-start sm:order-none sm:justify-self-auto"
        />

        <p class="cifra order-2 text-right text-lg font-bold text-highlighted sm:order-none">
          {{ formatearPesos(subtotalDeLinea(linea)) }}
        </p>
        <UButton
          icon="i-lucide-trash-2"
          color="error"
          variant="ghost"
          size="lg"
          :aria-label="`Quitar ${linea.nombre} de la venta`"
          class="order-4 justify-self-end sm:order-none"
          :disabled="bloqueada"
          @click.stop="emit('quitar', linea.id)"
        />
      </li>
    </ol>
  </div>
</template>
