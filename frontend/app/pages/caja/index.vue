<!--
  Caja: el turno de la caja según el tipo de negocio.
  - Restaurante (Zenda): cobrar los pedidos, domicilios y el cierre (TurnoDelRestaurante).
  - Supermercado (SuperZenda): cómo van las cajas, la caja de este equipo, retiros, egresos y
    el cierre (TurnoDelSupermercado).
-->
<script setup>
definePageMeta({ seccion: 'caja' });

const sesion = useSesionStore();
</script>

<template>
  <TurnoDelSupermercado v-if="sesion.tipoNegocio === 'supermercado'" />
  <TurnoDelRestaurante v-else />
</template>
