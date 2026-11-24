<!--
  Un negocio en la lista de la consola. Toda la fila abre su ficha.
  - Tablet horizontal y PC: una fila con columnas (negocio, plan, estado, vigencia y usuarios),
    alineadas con el encabezado de la lista.
  - Celular: una tarjeta, con el estado arriba a la derecha.
  Lo que coincide con la búsqueda se resalta en el nombre. Junto al nombre, su tipo: Zenda o
  SuperZenda.
-->
<script setup>
/** @typedef {import('~/utils/consola.js').NegocioDeLaConsola} NegocioDeLaConsola */

const props = defineProps({
  negocio: {
    type: /** @type {import('vue').PropType<NegocioDeLaConsola>} */ (Object),
    required: true,
  },
  busqueda: { type: String, default: '' },
});

const vigencia = computed(() =>
  vigenciaDelPlan(props.negocio.suscripcion, undefined, { deUnNegocio: true }),
);
const personalizado = computed(() => tienePlanPersonalizado(props.negocio.suscripcion));
</script>

<template>
  <NuxtLink
    :to="`/consola/negocios/${negocio.id}`"
    class="grid gap-x-4 gap-y-3 rounded-xl bg-default p-4 ring-1 ring-default transition-colors hover:bg-elevated/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:grid-cols-(--columnas-negocios) lg:items-center lg:rounded-none lg:px-5 lg:py-3.5 lg:ring-0"
  >
    <!-- Negocio, y el estado al lado en el celular. -->
    <div class="flex min-w-0 items-start justify-between gap-3">
      <div class="min-w-0">
        <div class="flex min-w-0 items-center gap-2">
          <p class="truncate font-semibold text-highlighted">
            <TextoResaltado :texto="negocio.nombre" :busqueda="busqueda" />
          </p>
          <SelloDelNicho :tipo="negocio.tipoNegocio" class="shrink-0" />
        </div>
        <p class="truncate text-sm text-muted">
          NIT {{ negocio.nit }}<template v-if="negocio.ciudad"> · {{ negocio.ciudad }}</template>
        </p>
      </div>
      <ChipEstado
        :apariencia="ESTADOS_SUSCRIPCION[negocio.suscripcion.estado]"
        tamano="sm"
        class="shrink-0 lg:hidden"
      />
    </div>

    <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      <span class="font-medium text-highlighted">{{ negocio.suscripcion.nombrePlan }}</span>
      <span class="text-sm text-muted">{{ precioDelNegocio(negocio.suscripcion) }}</span>
      <UBadge
        v-if="personalizado"
        color="primary"
        variant="soft"
        size="sm"
        icon="i-lucide-sliders-horizontal"
        label="Personalizado"
      />
    </div>

    <ChipEstado
      :apariencia="ESTADOS_SUSCRIPCION[negocio.suscripcion.estado]"
      tamano="sm"
      class="hidden justify-self-start lg:inline-flex"
    />

    <p class="text-sm text-pretty text-toned">{{ vigencia }}</p>

    <UsoDeUsuarios :usuarios="negocio.usuarios" />

    <UIcon name="i-lucide-chevron-right" class="hidden size-5 text-dimmed lg:block" />
  </NuxtLink>
</template>
