<!--
  Margen por producto (SuperZenda): lo que se ganó con cada producto en el periodo, del que más
  dejó al que menos, con lo vendido, lo que costó y el margen. Sale del costo guardado en cada
  venta (el de la última compra al momento de vender), sin impuestos.
  Lo que se vendió sin costo registrado no tiene margen: se marca para completarlo.
  Se ven los 10 primeros y un botón abre la lista completa.
-->
<script setup>
const props = defineProps({
  /** La respuesta de GET /reportes/margen. */
  margen: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
  limite: { type: Number, default: 10 },
});

const mostrarTodos = ref(false);
const visibles = computed(() =>
  mostrarTodos.value ? props.margen.productos : props.margen.productos.slice(0, props.limite),
);

/** @param {string | null} valor */
const esPerdida = (valor) => valor !== null && aDecimal(valor).isNegative();
</script>

<template>
  <section class="space-y-4 rounded-xl bg-default p-5 ring-1 ring-default">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-highlighted">Margen por producto</h2>
        <p class="text-sm text-muted">Lo vendido menos lo que costó, sin impuestos.</p>
      </div>
      <p v-if="margen.sinCosto.productos" class="flex items-center gap-1.5 text-sm text-warning">
        <UIcon name="i-lucide-triangle-alert" class="size-4 shrink-0" />
        {{ margen.sinCosto.productos }}
        {{ margen.sinCosto.productos === 1 ? 'producto vendido' : 'productos vendidos' }} sin costo
        ({{ formatearPesos(margen.sinCosto.ventas) }})
      </p>
    </header>

    <ul class="divide-y divide-default">
      <li
        v-for="producto in visibles"
        :key="producto.productoId"
        class="flex items-center justify-between gap-3 py-2.5"
      >
        <div class="min-w-0">
          <p class="truncate font-medium text-highlighted">{{ producto.producto }}</p>
          <p class="cifra truncate text-xs text-muted">
            {{ formatearCantidad(producto.cantidad) }} vendidos ·
            {{ formatearPesos(producto.ventas) }}
            <template v-if="producto.costo !== null">
              · costo {{ formatearPesos(producto.costo) }}
            </template>
          </p>
        </div>
        <div class="shrink-0 text-right">
          <template v-if="producto.margen !== null">
            <p
              class="cifra font-semibold"
              :class="esPerdida(producto.margen) ? 'text-error' : 'text-highlighted'"
            >
              {{ formatearPesos(producto.margen) }}
            </p>
            <p
              class="cifra text-xs"
              :class="esPerdida(producto.margen) ? 'font-medium text-error' : 'text-muted'"
            >
              {{ esPerdida(producto.margen) ? 'Pierde' : 'Gana' }}
              {{ formatearPorcentaje(aDecimal(producto.margenPorcentaje).abs()) }}
              <template v-if="producto.incompleto"> · sin costo en parte</template>
            </p>
          </template>
          <p v-else class="text-sm text-warning">Sin costo</p>
        </div>
      </li>
    </ul>

    <UButton
      v-if="margen.productos.length > limite"
      color="neutral"
      variant="ghost"
      block
      :label="mostrarTodos ? 'Ver menos' : `Ver los ${margen.productos.length} productos`"
      @click="mostrarTodos = !mostrarTodos"
    />
  </section>
</template>
