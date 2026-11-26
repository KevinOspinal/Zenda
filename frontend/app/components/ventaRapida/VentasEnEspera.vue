<!--
  Ventas en espera (F8): el cliente olvidó algo o le falta plata, y deja pasar al siguiente.
  Su venta se guarda en esta caja (hasta 5) y se sigue después, tal cual estaba. Descartar una
  es cancelar una venta: lo autoriza un supervisor (lo pide la pantalla).
-->
<script setup>
const abierto = defineModel('abierto', { type: Boolean, default: false });

const emit = defineEmits({
  /** @param {import('~/utils/ventaRapida.js').VentaEnEspera} _venta */
  descartar: (_venta) => true,
  /** Se guardó o se recuperó una venta. */
  cambio: () => true,
});

const ventaRapida = useVentaRapidaStore();
const toast = useToast();

function guardarActual() {
  const problema = ventaRapida.ponerEnEspera();
  if (problema) return avisar(problema);
  abierto.value = false;
  emit('cambio');
  toast.add({ title: 'Venta en espera', icon: 'i-lucide-pause', color: 'info' });
}

/** @param {string} uuid */
function seguir(uuid) {
  const problema = ventaRapida.recuperarDeEspera(uuid);
  if (problema) return avisar(problema);
  abierto.value = false;
  emit('cambio');
}

/** @param {string} titulo */
function avisar(titulo) {
  toast.add({ title: titulo, icon: 'i-lucide-circle-alert', color: 'warning' });
}

/** @param {string} fecha */
function hora(fecha) {
  return new Date(fecha).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
}
</script>

<template>
  <UModal v-model:open="abierto" title="Ventas en espera" :ui="{ content: 'sm:max-w-lg' }">
    <template #body>
      <div class="space-y-4">
        <UButton
          size="xl"
          block
          icon="i-lucide-pause"
          :label="
            ventaRapida.vacia
              ? 'La venta actual está vacía'
              : `Poner en espera esta venta · ${formatearPesos(ventaRapida.total)}`
          "
          :disabled="ventaRapida.vacia || ventaRapida.enEspera.length >= MAXIMO_EN_ESPERA"
          @click="guardarActual"
        />
        <p
          v-if="ventaRapida.enEspera.length >= MAXIMO_EN_ESPERA"
          class="text-center text-sm text-warning"
        >
          Ya hay {{ MAXIMO_EN_ESPERA }} en espera: cobra o descarta una para guardar otra.
        </p>

        <p v-if="!ventaRapida.enEspera.length" class="py-6 text-center text-sm text-muted">
          No hay ventas en espera.
        </p>
        <ul v-else class="space-y-2" aria-label="Ventas en espera">
          <li
            v-for="venta in ventaRapida.enEspera"
            :key="venta.uuidVenta"
            class="flex items-center gap-3 rounded-xl p-3 ring-1 ring-default"
          >
            <div class="min-w-0 flex-1">
              <p class="cifra text-lg font-bold text-highlighted">
                {{ formatearPesos(ventaRapida.totalDe(venta.lineas)) }}
              </p>
              <p class="truncate text-sm text-muted">
                {{ hora(venta.guardadaEn) }} ·
                {{ textoDeArticulos(articulosDeVenta(venta.lineas)) }} ·
                {{ venta.lineas[0]?.nombre }}
              </p>
            </div>
            <UButton
              icon="i-lucide-trash-2"
              color="error"
              variant="ghost"
              size="lg"
              :aria-label="`Descartar la venta de las ${hora(venta.guardadaEn)}`"
              @click="emit('descartar', venta)"
            />
            <UButton
              size="lg"
              icon="i-lucide-play"
              label="Seguir"
              @click="seguir(venta.uuidVenta)"
            />
          </li>
        </ul>
        <p v-if="ventaRapida.enEspera.length && !ventaRapida.vacia" class="text-xs text-muted">
          Al seguir con otra, la venta actual queda en espera en su lugar.
        </p>
      </div>
    </template>
  </UModal>
</template>
