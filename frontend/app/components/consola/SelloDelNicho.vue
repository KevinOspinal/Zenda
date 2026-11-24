<!--
  De qué tipo es un negocio, en la consola de Zenda: "Zenda" (restaurantes) o "SuperZenda"
  (supermercados), con su ícono para que no dependa del color.
-->
<script setup>
const props = defineProps({
  /** El `tipoNegocio` del negocio o del plan (sin él, restaurante). */
  tipo: { type: String, default: 'restaurante' },
});

const nicho = computed(() => datosDelNicho(props.tipo));
const esSupermercado = computed(() => props.tipo === 'supermercado');
</script>

<template>
  <UBadge
    :color="esSupermercado ? 'secondary' : 'neutral'"
    :variant="esSupermercado ? 'soft' : 'subtle'"
    size="sm"
    :icon="nicho.icono"
    :label="nicho.marca"
    :title="nicho.descripcion"
  />
</template>
