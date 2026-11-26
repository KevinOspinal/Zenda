<!--
  Un producto de la venta en "Devolver productos" (DevolverProductos): cuánto compró, cuánto ya
  devolvió y cuánto devuelve ahora. Nunca más de lo que queda.
  - Por unidad, con − y +. A granel (kilos, libras...), se devuelve todo lo que queda o nada:
    no se vuelve a pesar en la caja.
  - "Llegó dañado": no vuelve al inventario para vender; queda como merma.
  - A la derecha, lo que vale lo que devuelve (con el descuento de la promoción repartido).
-->
<script setup>
const props = defineProps({
  /** La línea como la da GET /devoluciones/venta/:pedidoId. */
  linea: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
  deshabilitado: { type: Boolean, default: false },
});

/** Cuánto devuelve ahora, como texto ("2", "1.250"). */
const cantidad = defineModel('cantidad', { type: String, default: '0' });
const danado = defineModel('danado', { type: Boolean, default: false });

const unidad = computed(() => datosDeUnidad(props.linea.unidad));
const queda = computed(() => quedaPorDevolver(props.linea));
const devuelve = computed(() => aDecimal(cantidad.value || 0));
const valor = computed(() => valorDeLoDevuelto(props.linea, cantidad.value));
const yaDevolvio = computed(() => aDecimal(props.linea.devuelto).greaterThan(0));
const nada = computed(() => queda.value.isZero());

/** @param {number} paso */
function cambiar(paso) {
  const nueva = Decimal.min(Decimal.max(devuelve.value.plus(paso), 0), queda.value);
  cantidad.value = nueva.toString();
  if (nueva.isZero()) danado.value = false;
}

function devolverTodoONada() {
  cantidad.value = devuelve.value.isZero() ? queda.value.toString() : '0';
  if (devuelve.value.isZero()) danado.value = false;
}

const cantidadConUnidad = (/** @type {import('~/utils/dinero.js').ValorDinero} */ valor) =>
  `${formatearCantidad(valor)} ${unidad.value.corta}`;
</script>

<template>
  <li
    class="space-y-2 rounded-xl p-3 ring-1 transition-colors"
    :class="devuelve.greaterThan(0) ? 'bg-primary/5 ring-primary/40' : 'bg-default ring-default'"
  >
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <p class="font-medium text-highlighted">{{ linea.nombre }}</p>
        <p class="cifra text-sm text-muted">
          Compró {{ cantidadConUnidad(linea.cantidad) }} ·
          {{ formatearPesos(linea.precioUnitario) }} c/u
          <template v-if="yaDevolvio">
            · ya devolvió {{ cantidadConUnidad(linea.devuelto) }}</template
          >
        </p>
        <UBadge
          v-if="linea.promocion"
          color="success"
          variant="subtle"
          size="sm"
          icon="i-lucide-tag"
          :label="linea.promocion"
          class="mt-1"
        />
      </div>
      <p
        class="cifra shrink-0 font-semibold"
        :class="devuelve.greaterThan(0) ? 'text-highlighted' : 'text-dimmed'"
      >
        {{ formatearPesos(valor) }}
      </p>
    </div>

    <p v-if="nada" class="flex items-center gap-1.5 text-sm text-muted">
      <UIcon name="i-lucide-check-check" class="size-4" />
      Ya lo devolvió todo
    </p>

    <div v-else class="flex flex-wrap items-center justify-between gap-3">
      <div
        v-if="!unidad.aGranel"
        class="flex items-center gap-1"
        role="group"
        :aria-label="`Cuántas devuelve de ${linea.nombre}`"
      >
        <UButton
          icon="i-lucide-minus"
          color="neutral"
          variant="outline"
          size="lg"
          :disabled="deshabilitado || devuelve.isZero()"
          :aria-label="`Devolver una menos de ${linea.nombre}`"
          @click="cambiar(-1)"
        />
        <span
          class="cifra w-16 text-center text-lg font-semibold text-highlighted"
          aria-live="polite"
        >
          {{ formatearCantidad(devuelve) }}
          <span class="sr-only">de {{ formatearCantidad(queda) }}</span>
        </span>
        <UButton
          icon="i-lucide-plus"
          color="neutral"
          variant="outline"
          size="lg"
          :disabled="deshabilitado || devuelve.greaterThanOrEqualTo(queda)"
          :aria-label="`Devolver una más de ${linea.nombre}`"
          @click="cambiar(1)"
        />
      </div>
      <UButton
        v-else
        :icon="devuelve.isZero() ? 'i-lucide-undo-2' : 'i-lucide-check'"
        :label="`Devolver ${cantidadConUnidad(queda)}`"
        color="neutral"
        :variant="devuelve.isZero() ? 'outline' : 'solid'"
        size="lg"
        :disabled="deshabilitado"
        :aria-pressed="!devuelve.isZero()"
        @click="devolverTodoONada"
      />

      <UCheckbox
        v-if="devuelve.greaterThan(0)"
        v-model="danado"
        label="Llegó dañado"
        description="Queda como merma"
        :disabled="deshabilitado"
      />
    </div>
  </li>
</template>
