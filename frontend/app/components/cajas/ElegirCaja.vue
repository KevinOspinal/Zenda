<!--
  ¿Qué caja es este equipo? (SuperZenda). Se elige una vez y el equipo la recuerda, como la
  venta en curso. Cada caja dice si está libre o quién la abrió y desde cuándo. Un cajero no
  puede elegir la que abrió otra persona; el supervisor, el administrador y el dueño, sí.
  Usa la lista de cajas del store (la carga CajaDelEquipo).
-->
<script setup>
const caja = useCajaStore();
const cajas = useCajasStore();
const sesion = useSesionStore();
const ahora = useAhora(60_000);

const autoriza = computed(() => puede(sesion.rol, 'autorizarEnCaja'));
const gestionaCajas = computed(() => puede(sesion.rol, 'gestionarCajas'));

/** @param {import('~/stores/cajas.js').Caja} una */
function sePuedeUsar(una) {
  return puedeUsarLaCaja(una, { usuarioId: sesion.usuario?.id, autoriza: autoriza.value });
}

/** @param {import('~/stores/cajas.js').Caja} una */
function estadoDe(una) {
  if (!una.turno) return 'Libre: ábrela aquí';
  if (una.turno.abiertoPor.id === sesion.usuario?.id) {
    return `Tú la abriste ${haceCuanto(una.turno.abiertoEn, ahora.value)}`;
  }
  return `La abrió ${una.turno.abiertoPor.nombre} · ${haceCuanto(una.turno.abiertoEn, ahora.value)}`;
}
</script>

<template>
  <div class="mx-auto w-full max-w-3xl space-y-6 py-4 sm:py-8">
    <header class="space-y-2 text-center">
      <div class="mx-auto grid size-16 place-items-center rounded-2xl bg-primary/10">
        <UIcon name="i-lucide-monitor-smartphone" class="size-9 text-primary" />
      </div>
      <h2 class="text-2xl font-bold text-highlighted">¿Qué caja es este equipo?</h2>
      <p class="text-muted">
        Este equipo la recuerda. Puedes cambiarla cuando la caja esté cerrada.
      </p>
    </header>

    <UEmpty
      v-if="!cajas.activas.length"
      icon="i-lucide-calculator"
      title="No hay cajas activas"
      :description="
        gestionaCajas
          ? 'Crea o activa una caja en Caja → Administrar cajas para empezar a vender.'
          : 'Pídele al administrador que active una caja.'
      "
      :actions="
        gestionaCajas
          ? [{ label: 'Administrar cajas', icon: 'i-lucide-settings-2', to: '/caja' }]
          : []
      "
    />

    <ul v-else class="grid gap-3 sm:grid-cols-2">
      <li v-for="una in cajas.activas" :key="una.id">
        <button
          type="button"
          class="flex w-full items-center gap-4 rounded-2xl bg-default p-4 text-left ring-1 ring-default transition hover:ring-2 hover:ring-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:ring-1 disabled:hover:ring-default motion-reduce:transition-none"
          :disabled="!sePuedeUsar(una)"
          @click="caja.elegirCaja(una)"
        >
          <span
            class="grid size-12 shrink-0 place-items-center rounded-xl"
            :class="una.turno ? 'bg-primary/10' : 'bg-elevated'"
          >
            <UIcon
              :name="una.turno ? 'i-lucide-lock-open' : 'i-lucide-calculator'"
              class="size-6"
              :class="una.turno ? 'text-primary' : 'text-muted'"
            />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-lg font-semibold text-highlighted">
              {{ una.nombre }}
            </span>
            <span class="line-clamp-2 block text-sm text-muted">{{ estadoDe(una) }}</span>
          </span>
          <UBadge
            v-if="una.turno"
            :label="sePuedeUsar(una) ? 'Abierta' : 'Ocupada'"
            :icon="sePuedeUsar(una) ? 'i-lucide-circle-dot' : 'i-lucide-user-lock'"
            :color="sePuedeUsar(una) ? 'primary' : 'neutral'"
            variant="subtle"
          />
          <UIcon v-else name="i-lucide-chevron-right" class="size-5 text-dimmed" />
        </button>
      </li>
    </ul>
  </div>
</template>
