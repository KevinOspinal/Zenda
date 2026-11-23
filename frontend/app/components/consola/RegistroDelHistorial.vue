<!--
  Un registro del historial de la consola: quién hizo qué y sobre qué ("Kevin Acevedo registró
  un pago de La Industria"), a qué hora y de qué tipo. Lo afectado lleva a su página (la ficha
  del negocio o los planes). "Ver detalle" abre lo de antes y lo de ahora.
-->
<script setup>
/** @typedef {import('~/utils/historialConsola.js').RegistroDelHistorial} RegistroDelHistorial */

const props = defineProps({
  registro: {
    type: /** @type {import('vue').PropType<RegistroDelHistorial>} */ (Object),
    required: true,
  },
});

const abierto = ref(false);
const idDetalle = useId();
const apariencia = computed(() => aparienciaDelRegistro(props.registro.accion));
const enlace = computed(() => enlaceDelRegistro(props.registro));
const lineas = computed(() => lineasDelRegistro(props.registro));
const sobreQue = computed(() => sobreQueDelRegistro(props.registro));
</script>

<template>
  <li class="relative">
    <span
      class="absolute -start-[2.15rem] top-3.5 grid size-7 place-items-center rounded-full bg-default ring-2 ring-default"
      aria-hidden="true"
    >
      <UIcon :name="apariencia.icono" class="size-4 text-toned" />
    </span>
    <div class="space-y-2 rounded-xl bg-default p-4 ring-1 ring-default">
      <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <p class="min-w-0 text-pretty text-default">
          <span class="font-semibold text-highlighted">{{ registro.cuenta.nombre }}</span>
          {{ queSeHizo(registro) }}
          <ULink v-if="enlace" :to="enlace" class="font-semibold text-primary hover:underline">{{
            sobreQue
          }}</ULink>
          <span v-else-if="sobreQue" class="font-semibold text-highlighted">{{ sobreQue }}</span>
        </p>
        <time :datetime="registro.fecha" class="cifra shrink-0 text-sm text-muted">
          {{ formatearHora(registro.fecha) }}
        </time>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <ChipEstado :apariencia="apariencia" tamano="sm" />
        <UButton
          v-if="lineas.length"
          color="neutral"
          variant="ghost"
          size="sm"
          :trailing-icon="abierto ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
          :label="abierto ? 'Ocultar' : 'Ver detalle'"
          :aria-expanded="abierto"
          :aria-controls="idDetalle"
          @click="abierto = !abierto"
        />
      </div>

      <dl v-if="abierto" :id="idDetalle" class="space-y-2 border-t border-default pt-3 text-sm">
        <div v-for="linea in lineas" :key="linea.nombre" class="sm:flex sm:gap-3">
          <dt class="text-xs text-muted sm:w-32 sm:shrink-0 sm:text-sm">{{ linea.nombre }}</dt>
          <dd v-if="linea.valor !== undefined" class="min-w-0 text-highlighted">
            {{ linea.valor }}
          </dd>
          <dd v-else class="flex min-w-0 flex-wrap items-center gap-x-2 text-highlighted">
            <span class="text-muted line-through decoration-1">
              <span class="sr-only">Antes: </span>{{ linea.antes }}
            </span>
            <UIcon name="i-lucide-arrow-right" class="size-3.5 text-dimmed" aria-hidden="true" />
            <span><span class="sr-only">Ahora: </span>{{ linea.ahora }}</span>
          </dd>
        </div>
      </dl>
    </div>
  </li>
</template>
