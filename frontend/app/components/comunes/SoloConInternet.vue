<!--
  Envuelve cada página. Si la app se abrió sin internet (la sesión está "sin confirmar", ver
  stores/sesion.js), solo se ven las páginas que funcionan sin internet (la caja rápida, con
  `sinInternet: true` en definePageMeta). Las demás dicen que necesitan internet y llevan a la
  caja. Cuando vuelve la señal y se confirma la sesión, la página se ve sola.
-->
<script setup>
const props = defineProps({
  /** La página funciona sin internet. */
  disponible: { type: Boolean, default: false },
});

const sesion = useSesionStore();

const bloqueada = computed(() => sesion.sinConfirmar && !props.disponible);
const puedeVender = computed(
  () =>
    redireccionNecesaria({
      ruta: '/mostrador',
      seccion: 'mostrador',
      rol: sesion.rol,
      modulos: sesion.modulos,
      tipo: sesion.tipoNegocio,
    }) === null,
);
</script>

<template>
  <div v-if="bloqueada" class="grid min-h-[60vh] place-items-center">
    <UEmpty
      icon="i-lucide-cloud-off"
      title="Esta pantalla necesita internet"
      description="La app se abrió sin internet. Mientras vuelve, puedes seguir vendiendo en la caja: las ventas se guardan en este equipo."
      :actions="
        puedeVender
          ? [{ label: 'Ir a la caja', icon: 'i-lucide-scan-barcode', to: '/mostrador' }]
          : []
      "
    />
  </div>
  <slot v-else />
</template>
