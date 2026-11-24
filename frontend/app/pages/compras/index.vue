<!--
  Compras (SuperZenda, para la gerencia): la mercancía que llega de los proveedores con su
  costo y lo que se les debe.
  - Compras: las registradas, de la más reciente a la más antigua, con su estado de pago.
  - Por pagar: lo que se debe en total y lo vencido, de lo que vence primero a lo último, con
    «Pagar» en cada una.
  - Proveedores: sus datos, su plazo y lo que se le debe a cada uno.
  La pestaña queda en la dirección (?ver=por-pagar), así se vuelve a ella desde el detalle.
  «Registrar compra» lleva a /compras/nueva.
-->
<script setup>
definePageMeta({ seccion: 'compras' });

const ruta = useRoute();
const router = useRouter();

const PESTANAS = [
  { label: 'Compras', value: 'compras', icon: 'i-lucide-receipt-text' },
  { label: 'Por pagar', value: 'por-pagar', icon: 'i-lucide-calendar-clock' },
  { label: 'Proveedores', value: 'proveedores', icon: 'i-lucide-building-2' },
];
const pestana = computed({
  get: () =>
    PESTANAS.some((una) => una.value === ruta.query.ver) ? String(ruta.query.ver) : 'compras',
  set: (ver) => router.replace({ query: ver === 'compras' ? {} : { ver } }),
});
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <UTabs
        v-model="pestana"
        :items="PESTANAS"
        :content="false"
        size="lg"
        class="w-full sm:w-auto"
        :ui="{ leadingIcon: 'max-sm:hidden', trigger: 'max-sm:px-2' }"
        aria-label="Qué ver"
      />
      <UButton
        to="/compras/nueva"
        icon="i-lucide-truck"
        size="lg"
        label="Registrar compra"
        class="max-sm:w-full max-sm:justify-center"
      />
    </div>

    <ListaDeCompras v-if="pestana === 'compras'" />
    <CuentasPorPagar v-else-if="pestana === 'por-pagar'" />
    <ListaDeProveedores v-else />
  </div>
</template>
