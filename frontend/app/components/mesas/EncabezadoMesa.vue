<!--
  Encabezado de la tarjeta de una mesa: el nombre y quién la atiende (o los puestos, si está
  libre) y, debajo, el estado con su punto de color y cuánto lleva ocupada, con su reloj.

  Movimiento: al ocuparse, el avatar de quien la atiende llega con un rebote de resorte en
  lugar de los puestos; la etiqueta del estado nueva sube y la anterior se va hacia arriba.
  Con platos listos, el punto late. Con "reducir movimiento", solo cambia la opacidad.
-->
<script setup>
defineProps({
  nombre: { type: String, required: true },
  capacidad: { type: Number, required: true },
  /** Estado visual de la mesa (ver estadoVisualDeMesa). */
  estado: {
    type: /** @type {import('vue').PropType<'libre' | 'ocupada' | 'con_platos_listos'>} */ (String),
    required: true,
  },
  /** Nombre de quien tomó el pedido. */
  mesero: { type: String, default: null },
  /** Minutos desde que se abrió su pedido (solo si está ocupada). */
  minutosAbierta: { type: Number, default: null },
});

// Color del punto y de la etiqueta. Clases completas para que Tailwind las encuentre.
const COLOR = Object.freeze({
  libre: { punto: 'bg-success', texto: 'text-success' },
  ocupada: { punto: 'bg-warning', texto: 'text-warning' },
  con_platos_listos: { punto: 'bg-info', texto: 'text-info' },
});
</script>

<template>
  <span>
    <!-- min-h-7: el nombre queda a la misma altura con avatar (ocupada) o sin él (libre). -->
    <span class="flex min-h-7 items-center justify-between gap-2">
      <span class="min-w-0 truncate text-lg leading-tight font-bold text-highlighted">
        {{ nombre }}
      </span>
      <Transition name="llega" mode="out-in">
        <UAvatar v-if="mesero" :key="mesero" :alt="mesero" size="sm" class="shrink-0" />
        <span v-else class="inline-flex shrink-0 items-center gap-1 text-sm text-muted">
          <UIcon name="i-lucide-users" class="size-4" />
          {{ capacidad }}
        </span>
      </Transition>
    </span>

    <!-- En tarjetas angostas, el tiempo baja completo a otra línea en vez de cortarse. -->
    <span class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm font-semibold">
      <span class="inline-flex items-center gap-1.5">
        <span class="relative flex size-2 shrink-0" aria-hidden="true">
          <span
            v-if="estado === 'con_platos_listos'"
            class="absolute inset-0 rounded-full bg-info opacity-70 motion-safe:animate-ping"
          />
          <span
            class="relative size-2 rounded-full transition-colors duration-300"
            :class="COLOR[estado].punto"
          />
        </span>
        <Transition name="sube" mode="out-in">
          <!-- inline-block: el desplazamiento (translate) no se aplica a un elemento en línea. -->
          <span :key="estado" class="inline-block" :class="COLOR[estado].texto">
            {{ ESTADOS_MESA[estado].etiqueta }}
          </span>
        </Transition>
      </span>
      <span
        v-if="minutosAbierta !== null"
        class="cifra inline-flex items-center gap-1 font-medium whitespace-nowrap text-muted"
      >
        <UIcon name="i-lucide-timer" class="size-3.5" />
        {{ duracionCorta(minutosAbierta) }}
      </span>
    </span>
  </span>
</template>

<style scoped>
/* El avatar (o los puestos) llega con resorte; el anterior se encoge rápido. */
.llega-enter-active {
  transition:
    scale 420ms var(--ease-resorte),
    opacity 150ms ease-out;
}
.llega-leave-active {
  transition:
    scale 120ms ease-in,
    opacity 120ms ease-in;
}
.llega-enter-from,
.llega-leave-to {
  scale: 0.3;
  opacity: 0;
}

/* La etiqueta nueva sube desde abajo; la anterior se va hacia arriba. */
.sube-enter-active,
.sube-leave-active {
  transition:
    opacity 160ms ease-out,
    translate 160ms ease-out;
}
.sube-enter-from {
  opacity: 0;
  translate: 0 6px;
}
.sube-leave-to {
  opacity: 0;
  translate: 0 -6px;
}

@media (prefers-reduced-motion: reduce) {
  .llega-enter-from,
  .llega-leave-to {
    scale: 1;
  }
  .sube-enter-from,
  .sube-leave-to {
    translate: none;
  }
}
</style>
