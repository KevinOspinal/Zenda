<!--
  Registrar una compra (SuperZenda, para la gerencia): la mercancía que llegó de un proveedor.
  La pantalla está en RegistrarCompra; aquí solo va el regreso a Compras.
-->
<script setup>
definePageMeta({ seccion: 'compras' });
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <UButton
        to="/compras"
        icon="i-lucide-arrow-left"
        color="neutral"
        variant="ghost"
        label="Compras"
        class="-ms-2.5"
      />
      <p class="text-sm text-muted">
        Lo que llegó queda guardado en este equipo hasta registrarlo.
      </p>
    </div>
    <RegistrarCompra />
  </div>
</template>
