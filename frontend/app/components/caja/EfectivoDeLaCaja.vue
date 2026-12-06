<!--
  El botón «Efectivo» de la caja de un restaurante: un retiro (guardar efectivo aparte), un
  gasto (pagar el hielo o el gas con el efectivo del cajón) o abrir el cajón sin vender.
  Abre MovimientoDeCaja, que lo registra sin PIN (queda con el nombre de quien está en la caja)
  e imprime el comprobante. El resumen del turno se pone al día solo (lo hace el store).
-->
<script setup>
const sesion = useSesionStore();

const tipo = ref(
  /** @type {import('~/utils/movimientosDeCaja.js').TipoMovimientoCaja} */ ('retiro'),
);
const abierto = ref(false);

/** Las tres opciones del menú, con su nombre en un restaurante («Gasto»). */
const opciones = computed(() =>
  /** @type {const} */ (['retiro', 'egreso', 'apertura_cajon']).map((clave) => {
    const datos = datosDelMovimiento(clave, sesion.tipoNegocio);
    return {
      label: datos.accion,
      description: datos.ayuda,
      icon: datos.icono,
      onSelect: () => {
        tipo.value = clave;
        abierto.value = true;
      },
    };
  }),
);
</script>

<template>
  <UDropdownMenu :items="opciones" :content="{ align: 'end' }">
    <UButton
      icon="i-lucide-banknote"
      trailing-icon="i-lucide-chevron-down"
      color="neutral"
      variant="outline"
      label="Efectivo"
    />
  </UDropdownMenu>
  <MovimientoDeCaja v-model:abierto="abierto" :tipo="tipo" />
</template>
