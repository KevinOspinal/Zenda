<!--
  Lo que se ve al registrar una devolución (DevolverProductos): cuánto entregarle al cliente y
  cómo, o, si es un cambio, el saldo a favor que queda en la caja rápida para lo que se lleve.
  También cómo quedaron sus puntos y el botón para imprimir el comprobante otra vez.
-->
<script setup>
const props = defineProps({
  /** La respuesta de POST /devoluciones. */
  devolucion: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
  /** Ya estaba registrada (llegó dos veces): el dinero no se entrega otra vez. */
  repetida: { type: Boolean, default: false },
  /** Se está imprimiendo el comprobante. */
  imprimiendo: { type: Boolean, default: false },
});

const emit = defineEmits({ imprimir: () => true });

const efectivo = computed(() => aDecimal(props.devolucion.efectivo));
</script>

<template>
  <div class="space-y-5 py-2 text-center">
    <UAlert
      v-if="repetida"
      color="info"
      variant="subtle"
      icon="i-lucide-shield-check"
      title="Esta devolución ya estaba registrada"
      description="La primera sí llegó. No le entregues el dinero otra vez."
      class="text-left"
      role="alert"
    />

    <div v-if="devolucion.esCambio">
      <p class="text-sm font-medium text-muted">Saldo a favor para el cambio</p>
      <p class="cifra text-5xl font-extrabold text-highlighted">
        {{ formatearPesos(efectivo) }}
      </p>
      <p class="mx-auto mt-2 max-w-sm text-sm text-muted">
        Escanea en la caja rápida lo que se lleva: el saldo entra como parte del pago y solo cobras
        o devuelves la diferencia.
      </p>
    </div>
    <div v-else-if="efectivo.greaterThan(0)">
      <p class="text-sm font-medium text-muted">Devuélvele en efectivo</p>
      <p class="cifra text-5xl font-extrabold text-highlighted">
        {{ formatearPesos(efectivo) }}
      </p>
    </div>

    <ul
      v-if="devolucion.puntosDevueltos || devolucion.puntosQuitados"
      class="cifra mx-auto max-w-sm space-y-1 rounded-xl bg-warning/10 px-4 py-3 text-start text-sm"
    >
      <li v-if="devolucion.puntosDevueltos" class="flex items-center gap-2">
        <UIcon name="i-lucide-star" class="size-4 shrink-0 text-warning" />
        Le volvieron {{ formatearPuntos(devolucion.puntosDevueltos) }} que usó para pagar.
      </li>
      <li v-if="devolucion.puntosQuitados" class="flex items-center gap-2">
        <UIcon name="i-lucide-star-off" class="size-4 shrink-0 text-warning" />
        Se le quitaron {{ formatearPuntos(devolucion.puntosQuitados) }} que ganó con lo devuelto.
      </li>
    </ul>

    <p class="text-sm text-muted">
      Devolución No. {{ numeroDeDevolucion(devolucion.numero) }} ·
      {{ formatearPesos(devolucion.valor) }}
    </p>

    <UButton
      size="xl"
      color="neutral"
      variant="outline"
      icon="i-lucide-printer"
      label="Imprimir comprobante"
      :loading="imprimiendo"
      @click="emit('imprimir')"
    />
  </div>
</template>
