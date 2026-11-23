<!--
  Muestra la página solo si su módulo viene en el plan del negocio. Si no (alguien entró por un
  enlace o Zenda lo apagó mientras la veía), en su lugar se ve "Esto viene en el plan…" y la
  página no se monta, así que tampoco le pide nada al API.
  Va dentro del slot de <NuxtPage> (app.vue), no en el layout: así Nuxt siempre monta algo en la
  ruta (la página o la tarjeta), termina la navegación y la ruta que leen el layout y el título
  se pone al día. Si la tarjeta reemplazara a <NuxtPage>, la navegación nunca terminaría y quien
  la ve se quedaría en ella al ir a otra sección.
-->
<script setup>
const props = defineProps({
  /** La sección de la página (`seccion` en definePageMeta); sin sección, nada que revisar. */
  seccion: { type: String, default: undefined },
});

const sesion = useSesionStore();
const moduloQueFalta = computed(() => moduloQueLeFalta(props.seccion, sesion.modulos));
</script>

<template>
  <ModuloNoIncluido v-if="moduloQueFalta" :modulo="moduloQueFalta" />
  <slot v-else />
</template>
