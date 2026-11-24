<!--
  Un producto de la compra que se registra: cuánto llegó, cuánto costó cada unidad (o cada kilo)
  y lo que vale la línea. Debajo, cómo cambia el costo frente al que tenía y cuánto se gana con el
  precio de venta actual (ayuda para decidir si hay que subirlo). Si el producto no controla
  inventario, se avisa que la compra no le suma existencias.
  En PC es una fila; en el celular, una tarjeta.
-->
<script setup>
const props = defineProps({
  linea: {
    type: /** @type {import('vue').PropType<import('~/utils/compras.js').LineaDeCompra>} */ (
      Object
    ),
    required: true,
  },
});

const emit = defineEmits({
  /** @param {{ cantidad?: string, costo?: string }} _cambios */
  cambiar: (_cambios) => true,
  quitar: () => true,
});

const unidad = computed(() => datosDeUnidad(props.linea.unidad));
const problemaCantidad = computed(() => problemaDeCantidadComprada(props.linea));
const problemaCosto = computed(() => (props.linea.costo ? problemaDeCosto(props.linea) : null));
const subtotal = computed(() => subtotalDeCompra(props.linea));
const cambio = computed(() => cambioDeCosto(props.linea));
/** Lo que se gana por unidad con el precio de hoy y el costo nuevo. */
const ganancia = computed(() =>
  problemaDeCosto(props.linea) || aDecimal(normalizarNumero(props.linea.costo)).isZero()
    ? null
    : gananciaDelProducto(props.linea.precio, normalizarNumero(props.linea.costo)),
);

/** El texto del cambio de costo: "Antes $ 4.000 ↑". */
const textoDelCambio = computed(() => {
  if (cambio.value === 'nuevo') return 'Primer costo';
  if (!props.linea.costoAnterior || cambio.value === 'igual' || !cambio.value) return '';
  const flecha = cambio.value === 'sube' ? '↑' : '↓';
  return `Antes ${formatearPesos(props.linea.costoAnterior)} ${flecha}`;
});
</script>

<template>
  <li
    class="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_7rem_9rem_7rem_auto] md:items-start"
  >
    <!-- Producto -->
    <div class="min-w-0 md:pt-2">
      <p class="truncate font-semibold text-highlighted">{{ linea.nombre }}</p>
      <p class="truncate text-xs text-muted">
        {{
          [linea.marca, `Precio ${precioConUnidad(formatearPesos(linea.precio), linea.unidad)}`]
            .filter(Boolean)
            .join(' · ')
        }}
      </p>
      <p
        v-if="!linea.controlaStock"
        class="mt-1 inline-flex items-center gap-1 text-xs font-medium text-warning"
      >
        <UIcon name="i-lucide-info" class="size-3.5 shrink-0" />
        No controla inventario: no suma existencias
      </p>
    </div>
    <UButton
      icon="i-lucide-x"
      color="neutral"
      variant="ghost"
      class="md:order-last md:mt-1"
      :aria-label="`Quitar ${linea.nombre} de la compra`"
      @click="emit('quitar')"
    />

    <!-- Cantidad y costo: en el celular, lado a lado debajo del nombre. -->
    <div class="col-span-2 grid grid-cols-2 gap-2 md:contents">
      <UFormField
        :label="unidad.aGranel ? `Cantidad (${unidad.corta})` : 'Cantidad'"
        :error="problemaCantidad && linea.cantidad ? problemaCantidad : undefined"
        :ui="{ label: 'md:sr-only' }"
      >
        <UInput
          :model-value="linea.cantidad"
          :inputmode="unidad.aGranel ? 'decimal' : 'numeric'"
          size="lg"
          class="w-full"
          :color="linea.cantidad ? 'primary' : 'warning'"
          :highlight="!linea.cantidad"
          :placeholder="unidad.aGranel ? `¿Cuántos ${unidad.corta}?` : '¿Cuántos?'"
          :aria-label="`Cantidad de ${linea.nombre}`"
          :ui="{ base: 'cifra text-right' }"
          @update:model-value="(valor) => emit('cambiar', { cantidad: String(valor) })"
        />
      </UFormField>
      <UFormField
        :label="unidad.aGranel ? `Costo por ${unidad.corta}` : 'Costo unitario'"
        :error="problemaCosto ?? undefined"
        :ui="{ label: 'md:sr-only' }"
      >
        <CampoDinero
          :model-value="linea.costo"
          size="lg"
          :con-formato="false"
          :etiqueta="`Costo de ${linea.nombre}`"
          @update:model-value="(valor) => emit('cambiar', { costo: valor })"
        />
      </UFormField>
    </div>

    <!-- Lo que vale la línea, el cambio de costo y lo que se gana. -->
    <div
      class="col-span-2 flex items-baseline justify-between gap-3 md:col-span-1 md:block md:pt-2 md:text-right"
    >
      <p class="cifra font-semibold text-highlighted">
        {{ subtotal ? formatearPesos(subtotal) : '—' }}
      </p>
      <p class="cifra text-xs">
        <span
          v-if="textoDelCambio"
          class="md:block"
          :class="cambio === 'sube' ? 'text-warning' : 'text-muted'"
        >
          {{ textoDelCambio }}
        </span>
        <span v-if="textoDelCambio && ganancia" class="text-muted md:hidden"> · </span>
        <span
          v-if="ganancia"
          class="md:block"
          :class="ganancia.ganancia.isNegative() ? 'font-semibold text-error' : 'text-muted'"
        >
          {{ ganancia.ganancia.isNegative() ? 'Pierde' : 'Gana' }}
          {{ formatearPorcentaje(ganancia.porcentaje.abs()) }}
        </span>
      </p>
    </div>
  </li>
</template>
