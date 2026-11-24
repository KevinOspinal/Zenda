<!--
  Pie de la tarjeta de una mesa: una franja del color de su estado con lo más importante que
  pasa en ella (ver avisoDeLaMesa): "Nuevo pedido", "Sin enviar a cocina", "Esperando 25 min",
  "2 listos para llevar"…

  Movimiento: cuando el aviso cambia por un evento en vivo, el nuevo sube desde abajo y el
  anterior se va hacia arriba. En una mesa libre, al pasar el mouse sobre la tarjeta (el
  `group`), la franja se intensifica y la flecha avanza. Con "reducir movimiento", solo
  cambia la opacidad.
-->
<script setup>
const props = defineProps({
  /** Estado visual de la mesa (ver estadoVisualDeMesa). */
  estado: {
    type: /** @type {import('vue').PropType<'libre' | 'ocupada' | 'con_platos_listos'>} */ (String),
    required: true,
  },
  aviso: {
    type: /** @type {import('vue').PropType<import('~/utils/mesas.js').AvisoDeMesa>} */ (Object),
    required: true,
  },
});

// Fondo de la franja: el del estado; una mesa libre que no se puede abrir, en gris.
// Clases completas para que Tailwind las encuentre.
const FRANJA = Object.freeze({
  libre: 'border-success/20 bg-success/10 group-hover:bg-success/20',
  bloqueada: 'border-default bg-elevated/60',
  ocupada: 'border-warning/20 bg-warning/10',
  con_platos_listos: 'border-info/25 bg-info/10',
});

const TONO = Object.freeze({
  success: 'text-success',
  primary: 'text-primary',
  info: 'text-info',
  warning: 'text-warning',
  error: 'text-error',
  neutral: 'text-toned',
});

const franja = computed(() =>
  props.estado === 'libre' && !props.aviso.accion ? FRANJA.bloqueada : FRANJA[props.estado],
);
</script>

<template>
  <span
    class="flex min-h-10 items-center overflow-hidden rounded-b-2xl border-t px-3 text-xs font-semibold transition-colors duration-200 sm:px-3.5 sm:text-sm"
    :class="franja"
  >
    <Transition name="aviso" mode="out-in">
      <span
        :key="aviso.texto"
        class="inline-flex min-w-0 items-center gap-1.5"
        :class="TONO[aviso.tono]"
      >
        <UIcon
          v-if="!aviso.accion"
          :name="aviso.icono"
          class="size-4 shrink-0"
          :class="aviso.late && 'motion-safe:animate-pulse'"
        />
        <span class="truncate">{{ aviso.texto }}</span>
        <UIcon
          v-if="aviso.accion"
          :name="aviso.icono"
          class="size-4 shrink-0 transition-[translate] duration-200 motion-safe:group-hover:translate-x-1"
        />
      </span>
    </Transition>
  </span>
</template>

<style scoped>
/* El aviso nuevo sube desde abajo; el anterior se va hacia arriba. */
.aviso-enter-active,
.aviso-leave-active {
  transition:
    opacity 180ms ease-out,
    translate 180ms ease-out;
}
.aviso-enter-from {
  opacity: 0;
  translate: 0 8px;
}
.aviso-leave-to {
  opacity: 0;
  translate: 0 -8px;
}
@media (prefers-reduced-motion: reduce) {
  .aviso-enter-from,
  .aviso-leave-to {
    translate: none;
  }
}
</style>
