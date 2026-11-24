<!--
  Dibujo de una mesa vista desde arriba, como en un plano (ver figuraDeMesa en utils/mesas.js):
  una silla con respaldo por puesto y, si está ocupada, un plato por puesto sobre la mesa.

  - Libre: la mesa con su contorno y las sillas vacías.
  - Ocupada o con platos listos: las sillas "se sientan" una tras otra alrededor de la mesa,
    con un rebote de resorte, y después se sirven los platos, también uno por uno. Al
    liberarse, los platos se recogen y las sillas se vacían.
  - En el centro, una ficha con el ícono del estado ("+" para empezar un pedido, el candado,
    la campana de platos listos o el check de pagada). Al cambiar, la ficha se va y la nueva
    llega girando. El "+" gira al pasar el mouse sobre la tarjeta (la tarjeta es el `group`).
  - Un borde interior le da a la mesa su canto, y una sombra leve la separa del plano.
  Es decorativo: el estado ya lo dicen el texto y el pie de la tarjeta.
-->
<script setup>
const props = defineProps({
  /** Puestos de la mesa. */
  capacidad: { type: Number, required: true },
  /** Estado visual: libre, ocupada o con_platos_listos (ver estadoVisualDeMesa). */
  estado: {
    type: /** @type {import('vue').PropType<'libre' | 'ocupada' | 'con_platos_listos'>} */ (String),
    default: 'libre',
  },
  /** Ícono de la ficha del centro de la mesa; sin ícono, no hay ficha. */
  icono: { type: String, default: '' },
});

const figura = computed(() => figuraDeMesa(props.capacidad));
const ocupada = computed(() => props.estado !== 'libre');

const sillas = computed(() => figura.value.sillas.map(partesDeLaSilla));
const platos = computed(() => (ocupada.value ? figura.value.platos : []));

/** El borde interior de la mesa (su canto), 4 unidades hacia adentro. */
const canto = computed(() => {
  const { x, y, ancho, alto, radio } = figura.value.mesa;
  return { x: x + 4, y: y + 4, ancho: ancho - 8, alto: alto - 8, radio: Math.max(radio - 4, 2) };
});

// Color del dibujo según el estado. Clases completas para que Tailwind las encuentre.
const COLOR = Object.freeze({
  libre: 'text-success',
  ocupada: 'text-warning',
  con_platos_listos: 'text-info',
});
</script>

<template>
  <div class="relative transition-colors duration-300" :class="COLOR[estado]" aria-hidden="true">
    <svg
      :viewBox="`0 0 ${LIENZO_MESA.ancho} ${LIENZO_MESA.alto}`"
      class="block h-auto w-full overflow-visible drop-shadow-sm"
    >
      <g
        v-for="(silla, i) in sillas"
        :key="i"
        class="silla"
        :class="ocupada && 'sentada'"
        :style="{ '--orden': i }"
      >
        <rect
          :x="silla.respaldo.x"
          :y="silla.respaldo.y"
          :width="silla.respaldo.ancho"
          :height="silla.respaldo.alto"
          :rx="silla.respaldo.radio"
          fill="currentColor"
          :fill-opacity="ocupada ? 0.95 : 0.4"
        />
        <rect
          :x="silla.asiento.x"
          :y="silla.asiento.y"
          :width="silla.asiento.ancho"
          :height="silla.asiento.alto"
          :rx="silla.asiento.radio"
          fill="currentColor"
          stroke="currentColor"
          stroke-width="1.2"
          :fill-opacity="ocupada ? 0.7 : 0"
          :stroke-opacity="ocupada ? 0 : 0.55"
        />
      </g>

      <rect
        class="mesa"
        :x="figura.mesa.x"
        :y="figura.mesa.y"
        :width="figura.mesa.ancho"
        :height="figura.mesa.alto"
        :rx="figura.mesa.radio"
        fill="currentColor"
        stroke="currentColor"
        stroke-width="2"
        :fill-opacity="ocupada ? 0.18 : 0.06"
        :stroke-opacity="ocupada ? 0.9 : 0.55"
      />
      <rect
        :x="canto.x"
        :y="canto.y"
        :width="canto.ancho"
        :height="canto.alto"
        :rx="canto.radio"
        fill="none"
        stroke="currentColor"
        stroke-width="1"
        stroke-opacity="0.18"
      />

      <!-- Los platos: se sirven uno por uno después de que se sientan; se recogen al salir. -->
      <TransitionGroup tag="g" name="plato" appear>
        <g v-for="(plato, i) in platos" :key="i" class="plato" :style="{ '--orden': i }">
          <circle
            :cx="plato.x"
            :cy="plato.y"
            :r="PLATO.radio"
            stroke="currentColor"
            stroke-width="1"
            stroke-opacity="0.75"
            style="fill: var(--ui-bg)"
          />
          <circle
            :cx="plato.x"
            :cy="plato.y"
            :r="PLATO.radio * 0.55"
            fill="none"
            stroke="currentColor"
            stroke-width="0.7"
            stroke-opacity="0.4"
          />
        </g>
      </TransitionGroup>
    </svg>

    <!-- La ficha del centro: la que se va se encoge y la nueva llega girando. -->
    <Transition name="ficha" mode="out-in">
      <span
        v-if="icono"
        :key="icono"
        class="absolute top-1/2 left-1/2 grid size-6 -translate-1/2 place-items-center rounded-full bg-default shadow-sm ring-1 ring-current/30 sm:size-7"
      >
        <UIcon
          :name="icono"
          class="size-3.5 transition-[rotate] duration-300 ease-out sm:size-4"
          :class="[
            estado === 'con_platos_listos' && 'origin-top motion-safe:animate-campana',
            icono === 'i-lucide-plus' && 'motion-safe:group-hover:rotate-90',
          ]"
        />
      </span>
    </Transition>

    <span
      v-if="figura.sillasDeMas"
      class="cifra absolute right-0 bottom-0 rounded-full bg-elevated px-1.5 text-[11px] font-bold text-toned"
    >
      +{{ figura.sillasDeMas }}
    </span>
  </div>
</template>

<style scoped>
/* Las sillas se llenan o se vacían de color una tras otra alrededor de la mesa (--orden). */
.silla {
  transform-box: fill-box;
  transform-origin: center;
}
.silla rect {
  transition:
    fill-opacity 200ms ease-out,
    stroke-opacity 200ms ease-out;
  transition-delay: calc(var(--orden) * 30ms);
}
/* Al ocuparse la mesa, cada silla "se sienta": crece desde pequeña con un rebote de resorte. */
.silla.sentada {
  animation: sentarse 450ms var(--ease-resorte) both;
  animation-delay: calc(var(--orden) * 40ms);
}
@keyframes sentarse {
  from {
    scale: 0.4;
  }
  to {
    scale: 1;
  }
}
.mesa {
  transition:
    fill-opacity 250ms ease-out,
    stroke-opacity 250ms ease-out;
}

/* Los platos se sirven con resorte cuando las sillas ya se sentaron (120 ms después) y se
   recogen rápido, uno tras otro. */
.plato {
  transform-box: fill-box;
  transform-origin: center;
}
.plato-enter-active {
  transition:
    scale 450ms var(--ease-resorte),
    opacity 150ms ease-out;
  transition-delay: calc(120ms + var(--orden) * 45ms);
}
.plato-enter-from {
  scale: 0;
  opacity: 0;
}
.plato-leave-active {
  transition:
    scale 200ms ease-in,
    opacity 200ms ease-in;
  transition-delay: calc(var(--orden) * 25ms);
}
.plato-leave-to {
  scale: 0.3;
  opacity: 0;
}

/* La ficha del centro llega girando con resorte; la anterior se encoge. */
.ficha-enter-active {
  transition:
    scale 450ms var(--ease-resorte),
    rotate 450ms var(--ease-resorte),
    opacity 150ms ease-out;
}
.ficha-enter-from {
  scale: 0.2;
  rotate: -90deg;
  opacity: 0;
}
.ficha-leave-active {
  transition:
    scale 150ms ease-in,
    opacity 150ms ease-in;
}
.ficha-leave-to {
  scale: 0.2;
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .silla rect {
    transition-delay: 0ms;
  }
  .silla.sentada {
    animation: none;
  }
  .plato-enter-active,
  .plato-leave-active {
    transition-delay: 0ms;
  }
  .plato-enter-from,
  .plato-leave-to,
  .ficha-enter-from,
  .ficha-leave-to {
    scale: 1;
    rotate: none;
  }
}
</style>
