<!--
  Una compra (SuperZenda, para la gerencia): lo que llegó, a qué costo, cómo se pagó y lo que
  falta por pagarle al proveedor. La pantalla está en DetalleDeCompra.
-->
<script setup>
definePageMeta({ seccion: 'compras' });

const ruta = useRoute();
const compraId = computed(() => String(ruta.params.id));
</script>

<template>
  <div class="space-y-4">
    <UButton
      to="/compras"
      icon="i-lucide-arrow-left"
      color="neutral"
      variant="ghost"
      label="Compras"
      class="-ms-2.5"
    />
    <DetalleDeCompra :key="compraId" :compra-id="compraId" />
  </div>
</template>
