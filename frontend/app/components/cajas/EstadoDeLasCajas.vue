<!--
  Cómo van las cajas del supermercado (SuperZenda), para el supervisor, el administrador y el
  dueño: cada caja activa, si está abierta, quién la abrió, lo vendido y el efectivo que debe
  haber en su cajón. Se pone al día cada 30 segundos y con los avisos de caja abierta y cerrada.
  Desde aquí este equipo puede pasar a ser cualquiera de las cajas ("Usar en este equipo"), y
  la gerencia administra las cajas (agregar, renombrar, desactivar).
-->
<script setup>
const cajas = useCajasStore();
const caja = useCajaStore();
const sesion = useSesionStore();
const ahora = useAhora(60_000);

const gestionaCajas = computed(() => puede(sesion.rol, 'gestionarCajas'));
const administrando = ref(false);

/** El resumen del turno de cada caja abierta, por id de la caja (null si no se pudo traer). */
const resumenes = ref(
  /** @type {Record<string, import('~/stores/caja.js').ResumenTurno | null>} */ ({}),
);

/** Trae el resumen de las cajas abiertas. Si una falla, se queda con el último que se tenía. */
async function cargarResumenes() {
  const abiertas = cajas.activas.filter((una) => una.turno);
  const pares = await Promise.all(
    abiertas.map(async (una) => {
      try {
        const turno = await useApi().get('/caja/actual', { cajaId: una.id });
        return [una.id, turno.resumen];
      } catch {
        return [una.id, resumenes.value[una.id] ?? null];
      }
    }),
  );
  resumenes.value = Object.fromEntries(pares);
}

onMounted(async () => {
  await cajas.cargar();
  cargarResumenes();
});
// La lista cambia al cargarla de nuevo (cada 30 s o con un aviso en vivo): se traen los resúmenes.
watch(() => cajas.lista, cargarResumenes);
useIntervalFn(() => cajas.cargar(), 30_000);

/** @param {import('~/stores/cajas.js').Caja} una */
function usarEnEsteEquipo(una) {
  caja.elegirCaja(una);
}
</script>

<template>
  <section class="space-y-4" aria-labelledby="estado-cajas-titulo">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="estado-cajas-titulo" class="text-lg font-semibold text-highlighted">
          Cómo van las cajas
        </h2>
        <p class="text-sm text-muted">
          {{
            caja.faltaElegirCaja
              ? 'Este equipo no es una caja. Para abrir una o vender aquí, toca «Usar en este equipo».'
              : 'Lo vendido y el efectivo que debe haber en cada cajón.'
          }}
        </p>
      </div>
      <UButton
        v-if="gestionaCajas"
        icon="i-lucide-settings-2"
        color="neutral"
        variant="outline"
        label="Administrar cajas"
        @click="administrando = true"
      />
    </header>

    <div
      v-if="cajas.estado === 'cargando' || cajas.estado === 'sin_cargar'"
      class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      <USkeleton v-for="n in 3" :key="n" class="h-40 rounded-xl" />
    </div>
    <UAlert
      v-else-if="cajas.estado === 'error'"
      color="warning"
      variant="subtle"
      icon="i-lucide-wifi-off"
      title="No pudimos traer las cajas"
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cajas.cargar }]"
    />
    <p
      v-else-if="!cajas.activas.length"
      class="rounded-xl bg-elevated p-4 text-center text-sm text-muted"
    >
      No hay cajas activas. {{ gestionaCajas ? 'Agrega una en «Administrar cajas».' : '' }}
    </p>

    <ul v-else class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <li
        v-for="una in cajas.activas"
        :key="una.id"
        class="flex flex-col gap-3 rounded-xl bg-default p-4 ring-1"
        :class="caja.cajaId === una.id ? 'ring-2 ring-primary' : 'ring-default'"
      >
        <div class="flex items-center gap-2">
          <p class="min-w-0 flex-1 truncate font-semibold text-highlighted">{{ una.nombre }}</p>
          <UBadge
            :label="una.turno ? 'Abierta' : 'Cerrada'"
            :icon="una.turno ? 'i-lucide-lock-open' : 'i-lucide-lock'"
            :color="una.turno ? 'success' : 'neutral'"
            variant="subtle"
          />
        </div>

        <template v-if="una.turno">
          <p class="truncate text-sm text-muted">
            {{ una.turno.abiertoPor.nombre }} · {{ haceCuanto(una.turno.abiertoEn, ahora) }}
          </p>
          <dl v-if="resumenes[una.id]" class="grid grid-cols-2 gap-2">
            <div class="rounded-lg bg-elevated/60 p-2">
              <dt class="text-xs text-muted">Vendido</dt>
              <dd class="cifra font-bold text-highlighted">
                {{ formatearPesos(resumenes[una.id]?.totalVendido ?? 0) }}
              </dd>
            </div>
            <div class="rounded-lg bg-elevated/60 p-2">
              <dt class="text-xs text-muted">En el cajón</dt>
              <dd class="cifra font-bold text-highlighted">
                {{ formatearPesos(resumenes[una.id]?.efectivoEsperado ?? 0) }}
              </dd>
            </div>
          </dl>
          <p v-else-if="resumenes[una.id] === null" class="text-sm text-muted">
            No pudimos traer cómo va. Lo intentamos de nuevo en un momento.
          </p>
          <USkeleton v-else class="h-14 rounded-lg" />
        </template>
        <p v-else class="text-sm text-muted">Nadie la está usando.</p>

        <p
          v-if="caja.cajaId === una.id"
          class="mt-auto flex h-8 items-center justify-center gap-1.5 text-sm font-medium text-primary"
        >
          <UIcon name="i-lucide-monitor-check" class="size-4" />
          Es este equipo
        </p>
        <UButton
          v-else
          class="mt-auto"
          color="neutral"
          variant="soft"
          icon="i-lucide-monitor-check"
          label="Usar en este equipo"
          block
          @click="usarEnEsteEquipo(una)"
        />
      </li>
    </ul>

    <USlideover v-if="gestionaCajas" v-model:open="administrando" title="Administrar cajas">
      <template #body>
        <AdministrarCajas />
      </template>
    </USlideover>
  </section>
</template>
