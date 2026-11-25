<!--
  Un código de barras Code 128 en SVG (ver utils/codigo128.js), con el número debajo. Se dibuja
  en milímetros para que salga nítido en el papel; las zonas en blanco de los lados (10
  módulos) son las que el lector necesita para encontrarlo.
-->
<script setup>
const props = defineProps({
  codigo: { type: String, required: true },
  /** Alto de las barras en milímetros. */
  alto: { type: Number, default: 8 },
  /** Ancho de un módulo en milímetros. */
  modulo: { type: Number, default: 0.25 },
});

const MARGEN = 10;
const dibujo = computed(() => {
  try {
    return barrasCode128(props.codigo);
  } catch {
    return null;
  }
});
const ancho = computed(() => ((dibujo.value?.ancho ?? 0) + MARGEN * 2) * props.modulo);
</script>

<template>
  <div v-if="dibujo" class="inline-flex flex-col items-center leading-none">
    <svg
      :width="`${ancho}mm`"
      :height="`${alto}mm`"
      :viewBox="`0 0 ${dibujo.ancho + MARGEN * 2} 10`"
      preserveAspectRatio="none"
      role="img"
      :aria-label="`Código ${codigo}`"
    >
      <rect
        v-for="(barra, indice) in dibujo.barras"
        :key="indice"
        :x="barra.x + MARGEN"
        y="0"
        :width="barra.ancho"
        height="10"
        fill="#000"
      />
    </svg>
    <span class="mt-[0.5mm] font-mono text-[2.3mm] tracking-wider">{{ codigo }}</span>
  </div>
</template>
