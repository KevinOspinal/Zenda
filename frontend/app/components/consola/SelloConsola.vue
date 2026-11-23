<!--
  Sello "Consola de Zenda": dice siempre que se está en la consola (donde se manejan todos los
  negocios) y no dentro de un negocio. Va arriba en la barra lateral y en el encabezado del
  celular. `compacto`: solo el escudo, con el nombre para los lectores de pantalla.
-->
<script setup>
defineProps({
  compacto: { type: Boolean, default: false },
});
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 rounded-full bg-primary/10 font-semibold text-primary ring-1 ring-primary/25"
    :class="compacto ? 'p-1.5' : 'px-2.5 py-1 text-xs'"
  >
    <UIcon name="i-lucide-shield-check" class="size-4 shrink-0" />
    <span :class="compacto && 'sr-only'">Consola de Zenda</span>
  </span>
</template>
