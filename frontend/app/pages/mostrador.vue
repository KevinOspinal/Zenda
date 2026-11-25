<!--
  Vender en el mostrador.
  - Restaurante (Zenda): un pedido sin mesa, pensado para cobrar al instante (también se puede
    enviar a la cocina). Al cobrar, empieza una venta nueva.
  - Supermercado (SuperZenda): la caja rápida, para escanear y cobrar desde el teclado.
-->
<script setup>
// La caja rápida de un supermercado sigue vendiendo sin internet (ver SoloConInternet).
definePageMeta({ seccion: 'mostrador', sinInternet: true });

const sesion = useSesionStore();
const pedidoId = ref('');
/** Cambia en cada venta nueva para que la pantalla empiece limpia. */
const venta = ref(0);

function ventaNueva() {
  pedidoId.value = '';
  venta.value += 1;
}
</script>

<template>
  <CajaRapida v-if="sesion.tipoNegocio === 'supermercado'" />
  <TomarPedido
    v-else
    :key="venta"
    :pedido-id="pedidoId"
    @creado="(id) => (pedidoId = id)"
    @cobrado="ventaNueva"
  />
</template>
