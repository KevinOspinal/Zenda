<!--
  Últimos recibos de venta, para reimprimir uno rápido desde la caja (por ejemplo, si la
  impresora falló o el cliente lo pide de nuevo). Se busca uno viejo por su número.
  La reimpresión sale marcada como COPIA (ver useImpresionDeRecibo).
  En un supermercado (`delSupermercado`) también:
  - Se devuelven o cambian productos de una venta de los últimos 30 días (DevolverProductos).
  - Se anula una venta cobrada mientras su turno siga abierto y no tenga devoluciones
    (AnularVenta). Las ventas anuladas se ven marcadas y no se reimprimen.
-->
<script setup>
const props = defineProps({
  /** SuperZenda: "Devolver" y "Anular" en las ventas que todavía lo permiten. */
  delSupermercado: { type: Boolean, default: false },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });

const recibos = useRecibosStore();
const sesion = useSesionStore();
const toast = useToast();
const { imprimir } = useImpresionDeRecibo();

/** Lo que se escribe en el buscador: solo cuentan los dígitos ("000007" busca el 7). */
const busqueda = ref('');
const numeroBuscado = computed(() => Number(busqueda.value.replace(/\D/g, '')) || null);

// Al abrir, siempre se ven los últimos recibos.
watch(
  abierto,
  (estaAbierto) => {
    if (!estaAbierto) return;
    busqueda.value = '';
    recibos.cargar();
  },
  { immediate: true },
);

// Se busca cuando se deja de escribir, sin repetir la consulta que ya se hizo.
watchDebounced(
  numeroBuscado,
  (numero) => {
    if (abierto.value && numero !== recibos.numeroBuscado) recibos.cargar(numero);
  },
  { debounce: 350 },
);

/** @param {any} recibo */
const metodosDePago = (recibo) =>
  [...new Set(recibo.pedido.pagos.map((/** @type {any} */ pago) => pago.metodo))]
    .map((metodo) => METODOS_PAGO[/** @type {keyof typeof METODOS_PAGO} */ (metodo)].etiqueta)
    .join(' + ');

/** @param {any} recibo */
const estaAnulada = (recibo) => recibo.pedido.estado === 'anulado';

/** @param {any} recibo */
const tieneDevoluciones = (recibo) => Boolean(recibo.pedido.devoluciones?.length);

// Solo se anula una venta cobrada en un turno que sigue abierto (no se toca un arqueo cerrado)
// y sin devoluciones (lo que queda se devuelve).
const puedeAnular = computed(
  () => props.delSupermercado && puede(sesion.rol, 'anularVentasDelSuper'),
);
/** @param {any} recibo */
const sePuedeAnular = (recibo) =>
  puedeAnular.value &&
  recibo.pedido.estado === 'pagado' &&
  !recibo.pedido.turno?.cerradoEn &&
  !tieneDevoluciones(recibo);

// Se devuelve de una venta cobrada hasta 30 días después (el servidor lo revisa otra vez).
const puedeDevolver = computed(
  () => props.delSupermercado && puede(sesion.rol, 'devolverProductos'),
);
/** @param {any} recibo */
const sePuedeDevolver = (recibo) =>
  puedeDevolver.value &&
  recibo.pedido.estado === 'pagado' &&
  dentroDelPlazoParaDevolver(recibo.emitidoEn);

const reciboParaDevolver = ref(/** @type {any} */ (null));
const devolviendo = ref(false);
/** @param {any} recibo */
function pedirDevolver(recibo) {
  reciboParaDevolver.value = recibo;
  devolviendo.value = true;
}

const reciboParaAnular = ref(/** @type {any} */ (null));
const anulando = ref(false);
/** @param {any} recibo */
function pedirAnular(recibo) {
  reciboParaAnular.value = recibo;
  anulando.value = true;
}

/** Id del recibo que se está preparando para imprimir. */
const imprimiendo = ref('');

/** @param {any} recibo */
async function reimprimir(recibo) {
  imprimiendo.value = recibo.id;
  try {
    const pedido = await recibos.traerPedido(recibo.pedidoId);
    await imprimir(pedido, { copia: true });
  } catch (error) {
    toast.add({
      title: error instanceof ErrorApi ? error.message : MENSAJE_ERROR_GENERICO,
      description: 'No se pudo preparar el recibo. Inténtalo de nuevo.',
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
  } finally {
    imprimiendo.value = '';
  }
}
</script>

<template>
  <USlideover
    v-model:open="abierto"
    title="Últimos recibos"
    :description="
      delSupermercado
        ? 'Reimprime un recibo (sale marcado como copia), devuelve productos o anula una venta.'
        : 'Reimprime un recibo: sale marcado como copia.'
    "
  >
    <template #body>
      <div class="space-y-4">
        <UInput
          v-model="busqueda"
          icon="i-lucide-search"
          size="lg"
          class="w-full"
          inputmode="numeric"
          maxlength="10"
          placeholder="Buscar por número de recibo"
          aria-label="Buscar por número de recibo"
        />

        <div v-if="recibos.estadoCarga === 'cargando'" class="space-y-2">
          <USkeleton v-for="n in 4" :key="n" class="h-20 rounded-xl" />
        </div>

        <UEmpty
          v-else-if="recibos.estadoCarga === 'error'"
          icon="i-lucide-wifi-off"
          title="No pudimos cargar los recibos"
          description="Revisa la conexión e inténtalo de nuevo."
          :actions="[
            {
              label: 'Reintentar',
              icon: 'i-lucide-rotate-cw',
              onClick: () => recibos.cargar(numeroBuscado),
            },
          ]"
        />

        <UEmpty
          v-else-if="!recibos.lista.length && recibos.numeroBuscado"
          variant="naked"
          icon="i-lucide-search-x"
          :title="`No encontramos el recibo No. ${numeroDeRecibo(recibos.numeroBuscado)}`"
          description="Revisa el número e inténtalo de nuevo."
        />

        <UEmpty
          v-else-if="!recibos.lista.length"
          variant="naked"
          icon="i-lucide-receipt"
          title="Aún no hay recibos"
          description="Cada venta cobrada genera su recibo y aparece aquí."
        />

        <ul v-else class="space-y-2" aria-label="Recibos de venta">
          <li
            v-for="recibo in recibos.lista"
            :key="recibo.id"
            class="flex flex-wrap items-center gap-3 rounded-xl bg-default p-3 ring-1 ring-default"
          >
            <div class="min-w-48 flex-1">
              <p class="flex items-baseline justify-between gap-2">
                <span class="flex items-center gap-2">
                  <span class="cifra font-semibold text-highlighted">
                    No. {{ numeroDeRecibo(recibo.numero) }}
                  </span>
                  <UBadge
                    v-if="estaAnulada(recibo)"
                    color="error"
                    variant="subtle"
                    icon="i-lucide-ban"
                    label="Anulada"
                  />
                  <UBadge
                    v-else-if="tieneDevoluciones(recibo)"
                    color="neutral"
                    variant="subtle"
                    icon="i-lucide-undo-2"
                    label="Con devolución"
                  />
                </span>
                <span
                  class="cifra font-bold"
                  :class="estaAnulada(recibo) ? 'text-muted line-through' : 'text-highlighted'"
                >
                  {{ formatearPesos(recibo.pedido.total) }}
                </span>
              </p>
              <p class="truncate text-sm text-muted">
                {{ nombreDelPedido(recibo.pedido, sesion.tipoNegocio) }} ·
                {{ fechaRelativa(recibo.emitidoEn) }}
              </p>
              <p class="text-xs text-muted">{{ metodosDePago(recibo) }}</p>
            </div>
            <!-- En un supermercado, los botones van siempre debajo: así la lista se ve pareja. -->
            <div
              v-if="!estaAnulada(recibo)"
              class="ms-auto flex gap-2"
              :class="delSupermercado && 'basis-full justify-end'"
            >
              <UTooltip v-if="sePuedeAnular(recibo)" text="Anular la venta">
                <UButton
                  icon="i-lucide-ban"
                  size="lg"
                  color="error"
                  variant="ghost"
                  :aria-label="`Anular la venta del recibo No. ${numeroDeRecibo(recibo.numero)}`"
                  @click="pedirAnular(recibo)"
                />
              </UTooltip>
              <UButton
                v-if="sePuedeDevolver(recibo)"
                icon="i-lucide-undo-2"
                label="Devolver"
                size="lg"
                color="neutral"
                variant="soft"
                :aria-label="`Devolver productos del recibo No. ${numeroDeRecibo(recibo.numero)}`"
                @click="pedirDevolver(recibo)"
              />
              <UButton
                icon="i-lucide-printer"
                label="Reimprimir"
                size="lg"
                variant="soft"
                :loading="imprimiendo === recibo.id"
                :aria-label="`Reimprimir recibo No. ${numeroDeRecibo(recibo.numero)}`"
                @click="reimprimir(recibo)"
              />
            </div>
          </li>
        </ul>

        <AnularVenta v-if="puedeAnular" v-model:abierto="anulando" :recibo="reciboParaAnular" />
        <DevolverProductos
          v-if="puedeDevolver"
          v-model:abierto="devolviendo"
          :recibo="reciboParaDevolver"
        />
      </div>
    </template>
  </USlideover>
</template>
