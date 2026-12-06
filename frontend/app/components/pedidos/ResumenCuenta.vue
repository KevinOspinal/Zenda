<!--
  La cuenta de un pedido: cada producto con su cantidad, opciones (término, adiciones con su
  precio...), notas, estado de cocina y valor. Si una promoción le descuenta (un 2x1, la hora
  feliz), se dice cuál y cuánto, y el valor sale ya descontado, con el de antes tachado.
  El descuento lo calcula el backend con todo el pedido: aquí solo se muestra.
  Los ítems tienen la forma que envía el API (GET /pedidos/:id).
  Un ítem se puede quitar mientras la cocina no haya empezado a prepararlo.
  Un supermercado (SuperZenda) no tiene cocina: no se muestra el estado de cocina.
-->
<script setup>
/**
 * Ítem de un pedido tal como lo envía el API.
 * @typedef {{ id: string, cantidad: string, precioUnitario: string, notas?: string | null,
 *   estadoCocina: 'pendiente' | 'preparando' | 'listo' | 'entregado',
 *   producto: { nombre: string }, opciones?: { nombre: string, precioExtra: string }[],
 *   descuento?: string | null, promocion?: { nombre: string } | null }} ItemPedido
 */

defineProps({
  items: { type: /** @type {import('vue').PropType<ItemPedido[]>} */ (Array), required: true },
  /** Sin el botón de quitar (por ejemplo, en el detalle de la caja). */
  soloLectura: { type: Boolean, default: false },
});

const emit = defineEmits({
  /** @param {ItemPedido} _item */
  quitar: (_item) => true,
});

const sesion = useSesionStore();

/**
 * Valor de la línea antes de promociones (precio × cantidad), solo para mostrar.
 * @param {ItemPedido} item
 */
function valorSinDescuento(item) {
  return aDecimal(item.precioUnitario).times(item.cantidad);
}

/**
 * Lo que le descontó una promoción (0 si no tuvo).
 * @param {ItemPedido} item
 */
function descuentoDe(item) {
  return aDecimal(item.descuento ?? 0);
}
</script>

<template>
  <TransitionGroup
    tag="ul"
    class="divide-y divide-default"
    enter-from-class="opacity-0 -translate-y-1"
    enter-active-class="transition duration-200 motion-reduce:transition-none"
    leave-to-class="opacity-0 translate-x-4"
    leave-active-class="transition duration-200 motion-reduce:transition-none"
  >
    <li v-for="item in items" :key="item.id" class="flex items-start gap-3 py-3">
      <span
        class="cifra grid size-9 shrink-0 place-items-center rounded-lg bg-elevated font-bold text-highlighted"
      >
        {{ formatearCantidad(item.cantidad) }}
      </span>

      <div class="min-w-0 flex-1 space-y-1.5">
        <p class="leading-snug font-medium text-highlighted">{{ item.producto.nombre }}</p>
        <p v-if="item.opciones?.length" class="cifra text-sm text-toned">
          {{ textoDeOpciones(item.opciones) }}
        </p>
        <p v-if="item.notas" class="flex items-start gap-1 text-sm font-medium text-warning">
          <UIcon name="i-lucide-message-square-text" class="mt-0.5 size-4 shrink-0" />
          {{ item.notas }}
        </p>
        <p
          v-if="descuentoDe(item).greaterThan(0)"
          class="cifra flex items-start gap-1 text-sm font-medium text-success"
        >
          <UIcon name="i-lucide-tag" class="mt-0.5 size-4 shrink-0" />
          {{ item.promocion?.nombre ?? 'Promoción' }} · −{{ formatearPesos(descuentoDe(item)) }}
        </p>
        <ChipEstado
          v-if="sesion.esRestaurante"
          :apariencia="ESTADOS_COCINA[item.estadoCocina]"
          tamano="sm"
        />
      </div>

      <div class="flex flex-col items-end gap-1">
        <span class="cifra font-semibold text-highlighted">
          {{ formatearPesos(valorSinDescuento(item).minus(descuentoDe(item))) }}
        </span>
        <span
          v-if="descuentoDe(item).greaterThan(0)"
          class="cifra -mt-1 text-xs text-muted line-through"
          aria-hidden="true"
        >
          {{ formatearPesos(valorSinDescuento(item)) }}
        </span>
        <UButton
          v-if="!soloLectura && item.estadoCocina === 'pendiente'"
          icon="i-lucide-trash-2"
          color="error"
          variant="ghost"
          class="size-11 justify-center"
          :aria-label="`Quitar ${item.producto.nombre}`"
          @click="emit('quitar', item)"
        />
      </div>
    </li>
  </TransitionGroup>
</template>
