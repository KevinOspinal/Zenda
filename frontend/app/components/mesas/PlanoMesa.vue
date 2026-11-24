<!--
  El plano de una mesa en su tarjeta: una cuadrícula de puntos del color de su estado, con una
  luz suave en el centro, y la mesa dibujada encima (FiguraMesa). Crece para que las tarjetas
  libres midan lo mismo que las ocupadas de su fila.

  Efectos de un cambio en vivo (`efecto`, ver efectoDelCambioDeMesa), una sola vez:
  - 'listos': tres ondas salen de debajo de la mesa, como el sonido de una campana.
  - 'liberada': un brillo pasa por encima de lado a lado, como al limpiar la mesa.
  Cada efecto trae su `clave`: si llega otro igual, vuelve a empezar. Con "reducir
  movimiento" no se muestran.
-->
<script setup>
defineProps({
  /** Puestos de la mesa. */
  capacidad: { type: Number, required: true },
  /** Estado visual: libre, ocupada o con_platos_listos (ver estadoVisualDeMesa). */
  estado: {
    type: /** @type {import('vue').PropType<'libre' | 'ocupada' | 'con_platos_listos'>} */ (String),
    required: true,
  },
  /** Ícono de la ficha del centro de la mesa. */
  icono: { type: String, default: '' },
  /** Efecto del último cambio en vivo, o null. */
  efecto: {
    type: /** @type {import('vue').PropType<{ tipo: 'listos' | 'liberada', clave: number } | null>} */ (
      Object
    ),
    default: null,
  },
});

// Fondo y color de los puntos según el estado. Clases completas para que Tailwind las encuentre.
const PLANO = Object.freeze({
  libre: 'bg-success/5 text-success group-hover:bg-success/10',
  ocupada: 'bg-warning/5 text-warning',
  con_platos_listos: 'bg-info/10 text-info',
});
</script>

<template>
  <span
    class="plano relative grid min-h-20 flex-1 place-items-center overflow-hidden rounded-xl px-3 py-3 transition-colors duration-300 sm:min-h-24"
    :class="PLANO[estado]"
  >
    <!-- Ondas de campana: salen de debajo de la mesa (van antes que ella). -->
    <span
      v-if="efecto?.tipo === 'listos'"
      :key="efecto.clave"
      class="pointer-events-none absolute inset-0 grid place-items-center"
      aria-hidden="true"
    >
      <span
        v-for="n in 3"
        :key="n"
        class="onda-de-campana col-start-1 row-start-1 size-16 rounded-full border-2 border-info"
        :style="{ '--n': n - 1 }"
      />
    </span>

    <FiguraMesa
      :capacidad="capacidad"
      :estado="estado"
      :icono="icono"
      class="w-full max-w-40 transition-[scale] duration-300 ease-out motion-safe:group-hover:scale-105"
    />

    <!-- Brillo de mesa limpia: pasa por encima de la mesa (va después de ella). -->
    <span
      v-if="efecto?.tipo === 'liberada'"
      :key="efecto.clave"
      class="brillo pointer-events-none absolute inset-0 dark:opacity-35"
      aria-hidden="true"
    />
  </span>
</template>

<style scoped>
/* La cuadrícula de puntos del color del estado (currentColor) y, encima, una luz suave en el
   centro, como si la mesa estuviera iluminada. */
.plano {
  background-image:
    radial-gradient(
      ellipse 70% 65% at center,
      color-mix(in oklab, currentColor 12%, transparent),
      transparent
    ),
    radial-gradient(color-mix(in oklab, currentColor 22%, transparent) 1px, transparent 1.5px);
  background-size:
    100% 100%,
    12px 12px;
  background-position: center;
}

/* Cada onda crece desde la mesa y se desvanece; la segunda y la tercera salen un poco después. */
.onda-de-campana {
  opacity: 0;
  animation: sonar 900ms cubic-bezier(0.2, 0.7, 0.3, 1) both;
  animation-delay: calc(var(--n) * 180ms);
}
@keyframes sonar {
  from {
    opacity: 0.75;
    scale: 0.6;
  }
  to {
    opacity: 0;
    scale: 3;
  }
}

/* Una franja clara cruza el plano en diagonal, una vez (más tenue en el tema oscuro). */
.brillo {
  background: linear-gradient(
    105deg,
    transparent 30%,
    color-mix(in oklab, white 75%, transparent) 50%,
    transparent 70%
  );
  translate: -100% 0;
  animation: limpiar 750ms cubic-bezier(0.45, 0, 0.2, 1) forwards;
}
@keyframes limpiar {
  to {
    translate: 100% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .onda-de-campana,
  .brillo {
    display: none;
  }
}
</style>
