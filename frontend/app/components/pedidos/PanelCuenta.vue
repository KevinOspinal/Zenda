<!--
  Panel de la cuenta: los productos del pedido, el total, el botón de enviar a cocina y la
  precuenta para llevar a la mesa. En tablet y PC va fijo a la derecha del menú; en el celular,
  dentro de un panel que sube desde abajo. El total lo calcula el backend (con las promociones
  ya descontadas): aquí solo se muestra, con lo que se ahorra el cliente si hay alguna.
  Un supermercado (SuperZenda) no tiene cocina ni mesas: solo se cobra.
-->
<script setup>
const props = defineProps({
  /** Pedido ya creado (para imprimir su precuenta). Vacío si aún no existe. */
  pedidoId: { type: String, default: '' },
  items: { type: /** @type {import('vue').PropType<any[]>} */ (Array), required: true },
  /** Total del pedido en pesos (texto del API o Decimal). */
  total: {
    type: /** @type {import('vue').PropType<import('~/utils/dinero.js').ValorDinero>} */ ([
      String,
      Object,
    ]),
    required: true,
  },
  /** Estado del pedido: nuevo (aún no existe), abierto o enviado_a_cocina. */
  estadoPedido: {
    type: /** @type {import('vue').PropType<'nuevo' | 'abierto' | 'enviado_a_cocina'>} */ (String),
    default: 'nuevo',
  },
  /** Hay cambios en camino: el total se actualiza al responder el API. */
  procesando: { type: Boolean, default: false },
  /** Se está enviando a la cocina. */
  enviando: { type: Boolean, default: false },
  /** La señal falló y lo último que se tocó se está enviando de nuevo. */
  reintentando: { type: Boolean, default: false },
  /** Quien toma el pedido también puede cobrarlo (cajero, administrador o dueño). */
  puedeCobrar: { type: Boolean, default: false },
});

const emit = defineEmits({
  /** @param {object} _item Ítem del pedido que se quiere quitar. */
  quitar: (_item) => true,
  enviar: () => true,
  cobrar: () => true,
});

const sesion = useSesionStore();
const { preparando, imprimirPrecuenta } = useImpresionDePrecuenta();
const ahorro = computed(() => ahorroConPromociones(props.items));
/** La precuenta se imprime cuando el pedido existe y tiene productos (solo en restaurantes). */
const hayPrecuenta = computed(
  () => sesion.esRestaurante && Boolean(props.pedidoId) && props.items.length > 0,
);
</script>

<template>
  <div class="flex h-full flex-col gap-4">
    <div class="min-h-0 flex-1 overflow-y-auto">
      <ResumenCuenta v-if="items.length" :items="items" @quitar="emit('quitar', $event)" />
      <UEmpty
        v-else
        variant="naked"
        icon="i-lucide-receipt"
        title="La cuenta está vacía"
        :description="
          sesion.esRestaurante
            ? 'Toca un producto del menú para agregarlo.'
            : 'Toca un producto para agregarlo.'
        "
      />
    </div>

    <div class="space-y-3 border-t border-default pt-4">
      <UAlert
        v-if="reintentando"
        color="warning"
        variant="subtle"
        icon="i-lucide-wifi-off"
        title="Enviando… sin señal"
        description="Lo seguimos intentando solos; no se duplica nada."
        role="status"
      />
      <div
        v-if="ahorro.greaterThan(0)"
        class="cifra -mb-1 flex items-center justify-between gap-3 text-sm font-medium text-success"
      >
        <span class="flex items-center gap-1">
          <UIcon name="i-lucide-tag" class="size-4 shrink-0" />
          Ahorro con promociones
        </span>
        <span>−{{ formatearPesos(ahorro) }}</span>
      </div>
      <div class="flex items-baseline justify-between gap-3">
        <span class="font-semibold text-toned">Total</span>
        <CifraAnimada
          :valor="total"
          class="text-3xl font-bold tracking-tight text-highlighted transition-opacity"
          :class="procesando && 'animate-pulse opacity-60'"
        />
      </div>

      <UButton
        v-if="puedeCobrar"
        block
        size="xl"
        icon="i-lucide-banknote"
        :label="`Cobrar ${formatearPesos(total)}`"
        :disabled="!items.length || procesando"
        @click="emit('cobrar')"
      />
      <template v-if="sesion.esRestaurante">
        <UAlert
          v-if="estadoPedido === 'enviado_a_cocina'"
          color="info"
          variant="subtle"
          icon="i-lucide-chef-hat"
          title="La cocina ya tiene este pedido"
          description="Lo que agregues le llega al instante."
        />
        <UButton
          v-else
          block
          :size="puedeCobrar ? 'lg' : 'xl'"
          :variant="puedeCobrar ? 'outline' : 'solid'"
          :color="puedeCobrar ? 'neutral' : 'primary'"
          icon="i-lucide-chef-hat"
          label="Enviar a cocina"
          :loading="enviando"
          :disabled="!items.length || procesando"
          @click="emit('enviar')"
        />
      </template>
      <!-- La cuenta para llevar a la mesa, con la propina sugerida y el QR de Bre-B. -->
      <UButton
        v-if="hayPrecuenta"
        block
        size="lg"
        color="neutral"
        variant="ghost"
        icon="i-lucide-printer"
        label="Imprimir precuenta"
        :loading="preparando"
        :disabled="procesando"
        @click="imprimirPrecuenta(pedidoId)"
      />
    </div>
  </div>
</template>
