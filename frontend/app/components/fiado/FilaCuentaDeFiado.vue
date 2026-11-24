<!--
  Un cliente en la lista de Fiado: su nombre y documento, cómo va (al día, con deuda, cupo
  agotado), lo que debe, cuánto del cupo ha usado (barra) y cuándo abonó por última vez.
  Tocarlo abre su estado de cuenta.
-->
<script setup>
const props = defineProps({
  cuenta: {
    type: /** @type {import('vue').PropType<import('~/utils/fiado.js').CuentaDeFiado>} */ (Object),
    required: true,
  },
});

const emit = defineEmits({ ver: () => true });

const apariencia = computed(() => estadoDeLaCuenta(props.cuenta));
const uso = computed(() => usoDelCupo(props.cuenta));
</script>

<template>
  <button
    type="button"
    class="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 text-left transition hover:bg-elevated/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none md:grid-cols-[minmax(0,1fr)_9rem_14rem_8rem]"
    @click="emit('ver')"
  >
    <span class="min-w-0">
      <span class="block truncate font-semibold text-highlighted">{{ cuenta.nombre }}</span>
      <span class="block truncate text-sm text-muted">
        {{ cuenta.tipoDocumento.toUpperCase() }} {{ cuenta.numeroDocumento }}
        <template v-if="cuenta.ultimoAbonoEn">
          · abonó {{ fechaRelativa(cuenta.ultimoAbonoEn) }}
        </template>
      </span>
    </span>

    <span class="hidden md:block">
      <ChipEstado :apariencia="apariencia" />
    </span>

    <!-- Cuánto del cupo ha usado. -->
    <span class="col-span-2 row-start-2 md:col-span-1 md:row-start-auto">
      <template v-if="uso !== null && cuenta.cupoFiado !== null">
        <UProgress
          :model-value="uso"
          size="sm"
          :color="uso >= 100 ? 'error' : uso >= 80 ? 'warning' : 'primary'"
          :aria-label="`Usó ${uso}% del cupo`"
        />
        <span class="cifra mt-1 block text-xs text-muted">
          Le quedan {{ formatearPesos(cuenta.disponible ?? 0) }} de
          {{ formatearPesos(cuenta.cupoFiado) }}
        </span>
      </template>
      <span v-else class="text-xs text-muted">Sin cupo: ya no se le fía</span>
    </span>

    <span class="text-right">
      <span class="cifra block text-lg font-bold text-highlighted">
        {{ formatearPesos(cuenta.saldoFiado) }}
      </span>
      <span class="block text-xs text-muted md:hidden">{{ apariencia.etiqueta }}</span>
    </span>
  </button>
</template>
