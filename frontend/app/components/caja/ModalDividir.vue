<!--
  Dividir la cuenta: tocar un producto lo pasa (una unidad a la vez) de la cuenta actual a
  la cuenta nueva, y tocarlo en la nueva lo devuelve. La cuenta actual debe conservar al
  menos un producto (regla del backend).
  Con promociones, cada cuenta las calcula con sus propios platos (un 2x1 vale solo si las dos
  unidades quedan en la misma): el total y el ahorro de cada una son la vista previa del backend
  (ver useCuentasDivididas). Mientras llega, o si no llega, muestra la suma sin promociones.
-->
<script setup>
const props = defineProps({
  /** Pedido a dividir, con sus ítems. */
  pedido: { type: /** @type {import('vue').PropType<any>} */ (Object), default: null },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });

const emit = defineEmits({
  /** @param {{ original: any, nuevo: any }} _cuentas */
  dividido: (_cuentas) => true,
});

const pedidos = usePedidosStore();
const toast = useToast();

/** Unidades de cada ítem que pasan a la cuenta nueva: { itemId: cantidad }. */
const aMover = ref(/** @type {Record<string, number>} */ ({}));
const dividiendo = ref(false);
watch(
  abierto,
  (estaAbierto) => {
    if (estaAbierto) aMover.value = {};
  },
  { immediate: true },
);

// Las dos cuentas y lo que vale cada una (con promociones, la vista previa del backend).
const {
  conPromociones,
  actual,
  nueva,
  puedeDividir,
  movimientos,
  totalDeLaCuenta,
  ahorroDeLaCuenta,
  totalesSinPromociones,
  fallaLaVistaPrevia,
} = useCuentasDivididas({ pedido: toRef(props, 'pedido'), aMover, abierto });

/**
 * Pasa una unidad de una cuenta a la otra (o lo que quede, si son fracciones).
 * @param {any} item
 * @param {1 | -1} sentido 1: a la cuenta nueva; -1: de vuelta a la actual.
 */
function mover(item, sentido) {
  const total = Number(item.cantidad);
  const movidas = aMover.value[item.id] ?? 0;
  const paso = Math.min(1, sentido > 0 ? total - movidas : movidas);
  aMover.value[item.id] = Math.max(0, Math.min(total, movidas + sentido * paso));
}

async function dividir() {
  dividiendo.value = true;
  try {
    const cuentas = await pedidos.dividir(props.pedido.id, movimientos.value);
    toast.add({
      title: 'Cuenta dividida',
      description: `Cuenta nueva por ${formatearPesos(cuentas.nuevo.total)}`,
      icon: 'i-lucide-split',
      color: 'success',
    });
    emit('dividido', cuentas);
    abierto.value = false;
  } catch (error) {
    toast.add({
      title: error instanceof ErrorApi ? error.message : MENSAJE_ERROR_GENERICO,
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
  } finally {
    dividiendo.value = false;
  }
}
</script>

<template>
  <UModal
    v-model:open="abierto"
    title="Dividir la cuenta"
    description="Toca un producto para pasarlo a la otra cuenta (una unidad a la vez)."
    :ui="{ content: 'lg:max-w-3xl' }"
  >
    <template #body>
      <div class="grid gap-4 sm:grid-cols-2">
        <section
          v-for="cuenta in [
            { id: 'actual', titulo: 'Cuenta actual', lineas: actual, sentido: 1 },
            { id: 'nueva', titulo: 'Cuenta nueva', lineas: nueva, sentido: -1 },
          ]"
          :key="cuenta.id"
          class="flex flex-col gap-2 rounded-xl bg-elevated/50 p-3 ring-1 ring-default"
          :aria-label="cuenta.titulo"
        >
          <header class="px-1">
            <div class="flex items-baseline justify-between gap-2">
              <h3 class="font-semibold text-highlighted">{{ cuenta.titulo }}</h3>
              <span
                class="cifra font-bold text-highlighted transition-opacity"
                :class="totalesSinPromociones && !fallaLaVistaPrevia && 'opacity-60'"
              >
                {{ formatearPesos(totalDeLaCuenta(cuenta.id)) }}
              </span>
            </div>
            <p
              v-if="ahorroDeLaCuenta(cuenta.id).greaterThan(0)"
              class="cifra flex items-center justify-end gap-1 text-sm font-medium text-success"
            >
              <UIcon name="i-lucide-tag" class="size-4 shrink-0" />
              Ahorro con promociones: {{ formatearPesos(ahorroDeLaCuenta(cuenta.id)) }}
            </p>
          </header>
          <TransitionGroup tag="ul" class="space-y-2">
            <li v-for="linea in cuenta.lineas" :key="linea.item.id">
              <button
                type="button"
                class="flex w-full items-center gap-3 rounded-lg bg-default p-3 text-left ring-1 ring-default transition hover:ring-accented active:scale-[0.99]"
                :aria-label="`Pasar una unidad de ${linea.item.producto.nombre}`"
                @click="mover(linea.item, /** @type {1 | -1} */ (cuenta.sentido))"
              >
                <span class="cifra min-w-7 font-bold text-highlighted">
                  {{ formatearCantidad(linea.cantidad) }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate">{{ linea.item.producto.nombre }}</span>
                  <span
                    v-if="linea.item.opciones?.length"
                    class="block truncate text-sm text-muted"
                  >
                    {{ textoDeOpciones(linea.item.opciones, { conPrecio: false }) }}
                  </span>
                </span>
                <UIcon
                  :name="cuenta.sentido > 0 ? 'i-lucide-arrow-right' : 'i-lucide-arrow-left'"
                  class="size-5 text-muted"
                />
              </button>
            </li>
          </TransitionGroup>
          <p v-if="!cuenta.lineas.length" class="py-6 text-center text-sm text-muted">
            {{ cuenta.id === 'nueva' ? 'Toca productos de la cuenta actual' : 'Sin productos' }}
          </p>
        </section>
      </div>
      <p v-if="nueva.length && !actual.length" class="mt-3 text-sm font-medium text-error">
        La cuenta actual debe conservar al menos un producto.
      </p>
      <p v-if="conPromociones" class="mt-3 flex items-start gap-1.5 text-sm text-muted">
        <UIcon name="i-lucide-tag" class="mt-0.5 size-4 shrink-0" />
        {{
          fallaLaVistaPrevia && totalesSinPromociones
            ? 'Estos valores van sin promociones: al dividir, cada cuenta las calcula de nuevo.'
            : 'Cada cuenta calcula sus promociones con sus platos: un 2x1 vale solo si las dos unidades quedan en la misma cuenta.'
        }}
      </p>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          size="lg"
          label="Cancelar"
          @click="abierto = false"
        />
        <UButton
          size="lg"
          icon="i-lucide-split"
          label="Dividir"
          :loading="dividiendo"
          :disabled="!puedeDividir"
          @click="dividir"
        />
      </div>
    </template>
  </UModal>
</template>
