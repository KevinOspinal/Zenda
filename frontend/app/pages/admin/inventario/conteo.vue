<!--
  Contar el inventario (SuperZenda: gerencia y supervisor). La pantalla está en
  ContarInventario; aquí solo va el regreso al inventario.
-->
<script setup>
definePageMeta({ seccion: 'inventario' });

const sesion = useSesionStore();
// Contar es de SuperZenda y de quienes autorizan (utils/roles.js).
const puedeContar = computed(
  () => sesion.tipoNegocio === 'supermercado' && puede(sesion.rol, 'contarInventario'),
);
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <UButton
        to="/admin/inventario"
        icon="i-lucide-arrow-left"
        color="neutral"
        variant="ghost"
        label="Inventario"
        class="-ms-2.5"
      />
      <p class="text-sm text-muted">Lo contado queda guardado en este equipo hasta enviarlo.</p>
    </div>
    <ContarInventario v-if="puedeContar" />
    <UEmpty
      v-else
      icon="i-lucide-lock"
      title="Contar el inventario es de SuperZenda"
      description="Lo hacen la gerencia y el supervisor."
      :actions="[{ label: 'Ver el inventario', icon: 'i-lucide-boxes', to: '/admin/inventario' }]"
    />
  </div>
</template>
