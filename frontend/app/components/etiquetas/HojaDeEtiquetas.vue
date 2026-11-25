<!--
  Las etiquetas en hojas carta: 3 columnas × 7 filas de 66 × 38 mm (21 por hoja), centradas en
  la hoja y con líneas punteadas para cortarlas. Es lo que se imprime (ver useImpresion) y la
  miniatura de la vista previa en la pantalla Etiquetas.
  - Cada hoja mide lo mismo que el papel: la impresión va sin márgenes del navegador (así no
    salen la fecha ni la dirección de la página arriba y abajo).
  - Los fondos se imprimen siempre (la franja negra de la promoción), aunque en el diálogo esté
    apagado "Gráficos de fondo".
-->
<script setup>
const props = defineProps({
  etiquetas: {
    type: /** @type {import('vue').PropType<import('~/utils/etiquetas.js').DatosDeEtiqueta[]>} */ (
      Array
    ),
    required: true,
  },
  conCodigo: { type: Boolean, default: true },
});

const hojas = computed(() => {
  /** @type {import('~/utils/etiquetas.js').DatosDeEtiqueta[][]} */
  const resultado = [];
  for (let inicio = 0; inicio < props.etiquetas.length; inicio += ETIQUETAS_POR_HOJA) {
    resultado.push(props.etiquetas.slice(inicio, inicio + ETIQUETAS_POR_HOJA));
  }
  return resultado;
});
const fecha = fechaDeLaEtiqueta();
</script>

<template>
  <div
    class="flex flex-col gap-[8mm] [-webkit-print-color-adjust:exact] [print-color-adjust:exact] print:gap-0"
  >
    <section
      v-for="(hoja, numero) in hojas"
      :key="numero"
      class="flex h-[279mm] w-[215.9mm] items-center justify-center overflow-hidden bg-white"
      :class="numero > 0 ? 'break-before-page' : ''"
      :aria-label="`Hoja ${numero + 1} de ${hojas.length}`"
    >
      <div class="grid grid-cols-[repeat(3,66mm)] grid-rows-[repeat(7,38mm)]">
        <div
          v-for="(datos, indice) in hoja"
          :key="`${datos.id}-${indice}`"
          class="border-r-[0.2mm] border-b-[0.2mm] border-dashed border-[#b4b4b4] [&:nth-child(-n+3)]:border-t-[0.2mm] [&:nth-child(3n+1)]:border-l-[0.2mm]"
        >
          <EtiquetaDeGondola :datos="datos" :con-codigo="conCodigo" :fecha="fecha" />
        </div>
      </div>
    </section>
  </div>
</template>
