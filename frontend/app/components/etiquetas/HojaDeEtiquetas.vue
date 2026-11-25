<!--
  Las etiquetas en hojas carta: 3 columnas × 7 filas (21 por hoja), con líneas punteadas para
  cortarlas. Es lo que se imprime (ver useImpresion) y también la vista previa de la pantalla
  Etiquetas. Cada hoja empieza en una página nueva.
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
</script>

<template>
  <div class="flex flex-col gap-[6mm] print:gap-0">
    <section
      v-for="(hoja, numero) in hojas"
      :key="numero"
      class="hoja-de-etiquetas grid w-[192mm] grid-cols-[repeat(3,64mm)] content-start bg-white"
      :class="numero > 0 ? 'break-before-page' : ''"
      :aria-label="`Hoja ${numero + 1} de ${hojas.length}`"
    >
      <EtiquetaDeGondola
        v-for="(datos, indice) in hoja"
        :key="`${datos.id}-${indice}`"
        :datos="datos"
        :con-codigo="conCodigo"
      />
    </section>
  </div>
</template>
