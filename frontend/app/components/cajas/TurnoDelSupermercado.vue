<!--
  La Caja (/caja) de un supermercado (SuperZenda):
  - El supervisor, el administrador y el dueño ven primero cómo van todas las cajas.
  - Luego, la caja de este equipo: su turno (desde cuándo, con qué base y quién la abrió), lo
    que más se hace (vender, retiro, egreso, abrir el cajón; con fiado, recibir un abono), el
    resumen, el efectivo que salió
    y lo cobrado con cada método. Desde aquí se cierra con arqueo.
  Atajos en PC: N vender, R últimos recibos (si el negocio entrega recibo de venta).
-->
<script setup>
const caja = useCajaStore();
const sesion = useSesionStore();
const ahora = useAhora(60_000);

const autoriza = computed(() => puede(sesion.rol, 'autorizarEnCaja'));
const laAbrioOtro = computed(
  () => caja.turno && caja.turno.abiertoPor && caja.turno.abiertoPor.id !== sesion.usuario?.id,
);

// Los negocios sin factura electrónica entregan recibo de venta y pueden reimprimirlo.
const entregaRecibos = computed(() => !facturaElectronica(sesion.negocio?.regimenImpuesto));
const verRecibos = ref(false);

// Retiro, egreso o abrir el cajón.
const tipoMovimiento = ref(
  /** @type {import('~/utils/movimientosDeCaja.js').TipoMovimientoCaja} */ ('retiro'),
);
const moviendo = ref(false);
/** @param {import('~/utils/movimientosDeCaja.js').TipoMovimientoCaja} tipo */
function mover(tipo) {
  tipoMovimiento.value = tipo;
  moviendo.value = true;
}
const ACCIONES_DE_EFECTIVO = /** @type {const} */ (['retiro', 'egreso', 'apertura_cajon']);
const recibiendoAbono = ref(false);

// Cerrar la caja: se usa una copia del turno, porque al cerrarse el turno deja de existir
// y el resumen del arqueo debe seguir visible.
const cerrando = ref(false);
const turnoParaCerrar = ref(/** @type {any} */ (null));
async function abrirCierre() {
  await caja.cargarTurno();
  turnoParaCerrar.value = caja.turno;
  cerrando.value = true;
}

defineShortcuts({
  n: () => navigateTo('/mostrador'),
  r: () => (verRecibos.value = entregaRecibos.value),
});
</script>

<template>
  <div class="space-y-8">
    <EstadoDeLasCajas v-if="autoriza" />

    <section class="space-y-5" aria-label="La caja de este equipo">
      <h2 v-if="autoriza && !caja.faltaElegirCaja" class="text-lg font-semibold text-highlighted">
        En este equipo
      </h2>

      <CajaDelEquipo :preguntar-caja="!autoriza">
        <template #cargando>
          <div class="space-y-4">
            <USkeleton class="h-14 rounded-xl" />
            <div class="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <USkeleton v-for="n in 4" :key="n" class="h-20 rounded-xl" />
            </div>
            <USkeleton class="h-64 rounded-xl" />
          </div>
        </template>

        <!-- Barra del turno: qué caja, desde cuándo, con qué base y quién la abrió. -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-default px-4 py-3 ring-1 ring-default"
        >
          <div class="flex min-w-0 items-center gap-3">
            <span class="relative flex size-3 shrink-0" aria-hidden="true">
              <span
                class="absolute inline-flex size-full rounded-full bg-primary opacity-60 motion-safe:animate-ping"
              />
              <span class="relative inline-flex size-3 rounded-full bg-primary" />
            </span>
            <p class="min-w-0 text-sm">
              <span class="font-semibold text-highlighted">
                {{ caja.cajaDelEquipo?.nombre }} abierta
              </span>
              <span class="cifra text-muted">
                · desde {{ fechaRelativa(caja.turno.abiertoEn) }} ({{
                  haceCuanto(caja.turno.abiertoEn, ahora)
                }}) · base {{ formatearPesos(caja.turno.montoInicial) }}
              </span>
              <span v-if="laAbrioOtro" class="text-muted">
                · la abrió {{ caja.turno.abiertoPor.nombre }}
              </span>
            </p>
          </div>
          <div class="flex flex-wrap gap-2">
            <UButton
              v-if="entregaRecibos"
              icon="i-lucide-printer"
              color="neutral"
              variant="ghost"
              @click="verRecibos = true"
            >
              Últimos recibos
              <UKbd value="R" class="ms-1 hidden lg:inline-flex" />
            </UButton>
            <UButton
              icon="i-lucide-lock"
              color="neutral"
              variant="outline"
              :label="`Cerrar ${caja.cajaDelEquipo?.nombre ?? 'la caja'}`"
              @click="abrirCierre"
            />
          </div>
        </div>

        <!-- Lo que más se hace, en grande y fácil de tocar. -->
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <NuxtLink
            to="/mostrador"
            class="col-span-2 flex items-center gap-3 rounded-xl bg-primary p-3 text-inverted shadow-sm transition hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] motion-reduce:transition-none sm:p-4 lg:col-span-1"
          >
            <span class="grid size-11 shrink-0 place-items-center rounded-lg bg-white/15">
              <UIcon name="i-lucide-scan-barcode" class="size-6" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-semibold sm:text-lg">Vender</span>
              <span class="hidden truncate text-sm opacity-85 sm:block">Escanea y cobra</span>
            </span>
            <UKbd value="N" color="neutral" class="hidden lg:inline-flex" />
          </NuxtLink>
          <button
            v-for="tipo in ACCIONES_DE_EFECTIVO"
            :key="tipo"
            type="button"
            class="flex items-center gap-3 rounded-xl bg-default p-3 text-left ring-1 ring-default transition hover:ring-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.99] motion-reduce:transition-none sm:p-4"
            :class="tipo === 'apertura_cajon' ? 'col-span-2 lg:col-span-1' : ''"
            @click="mover(tipo)"
          >
            <span class="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10">
              <UIcon :name="TIPOS_MOVIMIENTO_CAJA[tipo].icono" class="size-6 text-primary" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate font-semibold text-highlighted sm:text-lg">
                {{ TIPOS_MOVIMIENTO_CAJA[tipo].accion }}
              </span>
              <span class="hidden truncate text-sm text-muted sm:block">
                {{ TIPOS_MOVIMIENTO_CAJA[tipo].ayuda }}
              </span>
            </span>
          </button>
        </div>
        <UButton
          v-if="sesion.tiene('clientes')"
          color="neutral"
          variant="outline"
          size="lg"
          icon="i-lucide-hand-coins"
          label="Recibir abono de fiado"
          @click="recibiendoAbono = true"
        />

        <ResumenTurno :resumen="caja.turno.resumen" :monto-inicial="caja.turno.montoInicial" />

        <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div class="rounded-xl bg-default p-5 ring-1 ring-default">
            <MovimientosDelTurno :movimientos="caja.turno.movimientos ?? []" />
          </div>
          <div class="rounded-xl bg-default p-5 ring-1 ring-default">
            <PanelDelTurno :resumen="caja.turno.resumen" :con-recibos="entregaRecibos" />
          </div>
        </div>
      </CajaDelEquipo>
    </section>

    <!-- Fuera de las condiciones: el resultado del cierre debe seguir visible. -->
    <MovimientoDeCaja v-model:abierto="moviendo" :tipo="tipoMovimiento" />
    <RecibirAbono v-if="sesion.tiene('clientes')" v-model:abierto="recibiendoAbono" />
    <CerrarCaja v-model:abierto="cerrando" :turno="turnoParaCerrar" />
    <UltimosRecibos v-if="entregaRecibos" v-model:abierto="verRecibos" />
  </div>
</template>
