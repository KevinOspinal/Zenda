<!--
  Cuentas por pagar a los proveedores: arriba lo que se debe en total y lo que ya venció; abajo
  las compras con saldo, de la que vence primero a la última (las vencidas arriba, en rojo), con
  «Pagar» en cada una. Las cifras las suma el API.
-->
<script setup>
const datos = ref(
  /** @type {{ porPagar: string, vencido: string, compras: any[] } | null} */ (null),
);
/** cargando · listo · error */
const estado = ref('cargando');

async function cargar() {
  if (estado.value !== 'listo') estado.value = 'cargando';
  try {
    datos.value = await useApi().get('/compras/por-pagar');
    estado.value = 'listo';
  } catch {
    if (estado.value !== 'listo') estado.value = 'error';
  }
}
onMounted(cargar);

const pagando = ref(false);
const compraElegida = ref(/** @type {any} */ (null));
/** @param {any} compra */
function pagar(compra) {
  compraElegida.value = compra;
  pagando.value = true;
}

const vencidas = computed(
  () => datos.value?.compras.filter((compra) => compra.estado === 'vencida').length ?? 0,
);
</script>

<template>
  <section class="space-y-5" aria-label="Cuentas por pagar">
    <div v-if="estado === 'cargando'" class="space-y-4">
      <div class="grid grid-cols-2 gap-3">
        <USkeleton v-for="n in 2" :key="n" class="h-24 rounded-xl" />
      </div>
      <USkeleton v-for="n in 3" :key="n" class="h-16 rounded-xl" />
    </div>
    <UEmpty
      v-else-if="estado === 'error'"
      icon="i-lucide-wifi-off"
      title="No pudimos traer las cuentas por pagar"
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cargar }]"
    />

    <template v-else-if="datos">
      <div class="grid grid-cols-2 gap-3">
        <TarjetaIndicador
          destacada
          titulo="Por pagar"
          icono="i-lucide-calendar-clock"
          :valor="datos.porPagar"
          :detalle="`${datos.compras.length} ${datos.compras.length === 1 ? 'compra' : 'compras'}`"
        />
        <TarjetaIndicador
          titulo="Vencido"
          icono="i-lucide-calendar-x"
          :valor="datos.vencido"
          :detalle="
            vencidas
              ? `${vencidas} ${vencidas === 1 ? 'compra vencida' : 'compras vencidas'}`
              : 'Nada vencido'
          "
        />
      </div>

      <UEmpty
        v-if="!datos.compras.length"
        icon="i-lucide-circle-check"
        title="No se le debe nada a ningún proveedor"
        description="Las compras a crédito aparecen aquí hasta que se paguen."
      />
      <ul
        v-else
        class="divide-y divide-default overflow-hidden rounded-xl bg-default ring-1 ring-default"
      >
        <FilaDeCompra
          v-for="compra in datos.compras"
          :key="compra.id"
          :compra="compra"
          con-pagar
          @pagar="pagar(compra)"
        />
      </ul>
    </template>

    <PagarCompra v-model:abierto="pagando" :compra="compraElegida" @pagada="cargar" />
  </section>
</template>
