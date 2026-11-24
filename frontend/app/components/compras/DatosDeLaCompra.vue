<!--
  Los datos de la compra que se registra: a qué proveedor, el número de su factura, si se pagó
  de contado o queda a crédito (con la fecha en que vence) y una nota. Al elegir un proveedor
  que da crédito, se propone "A crédito" con el vencimiento a sus días de plazo.
  Escribe directo en el borrador (v-model:borrador, ver useBorradorDeCompra).
-->
<script setup>
/** El borrador de la compra (ver useBorradorDeCompra): se escribe directo en sus campos. */
const borrador = defineModel('borrador', {
  type: /** @type {import('vue').PropType<import('~/composables/useBorradorDeCompra.js').BorradorDeCompra>} */ (
    Object
  ),
  required: true,
});
const proveedores = useProveedoresStore();

const opciones = computed(() =>
  proveedores.activos.map((proveedor) => ({
    value: proveedor.id,
    label: proveedor.nombre,
    description:
      proveedor.plazoDias === 0 ? 'De contado' : `${proveedor.plazoDias} días de crédito`,
  })),
);
const elegido = computed(() =>
  proveedores.activos.find((proveedor) => proveedor.id === borrador.value.proveedorId),
);

// Un proveedor que da crédito propone "A crédito" con la fecha de su plazo.
watch(
  () => borrador.value.proveedorId,
  () => {
    // Solo al cambiarlo: al abrir un borrador guardado se respeta lo que ya se había elegido.
    if (!elegido.value) return;
    const plazo = elegido.value.plazoDias;
    borrador.value.formaPago = plazo > 0 ? 'credito' : 'contado';
    borrador.value.venceEl = plazo > 0 ? sumarDiasA(diaEnColombia(), plazo) : '';
  },
);

/** @param {'contado' | 'credito'} forma */
function elegirForma(forma) {
  borrador.value.formaPago = forma;
  if (forma === 'contado') borrador.value.venceEl = '';
  else if (!borrador.value.venceEl) {
    borrador.value.venceEl = sumarDiasA(diaEnColombia(), elegido.value?.plazoDias || 30);
  }
}
</script>

<template>
  <div class="space-y-4">
    <UFormField label="Proveedor" required>
      <USelectMenu
        v-model="borrador.proveedorId"
        :items="opciones"
        value-key="value"
        size="lg"
        class="w-full"
        placeholder="Elige el proveedor"
        :search-input="{ placeholder: 'Buscar proveedor' }"
        :loading="proveedores.estado === 'cargando'"
      >
        <template #empty>
          <span class="text-sm text-muted">
            Ningún proveedor activo.
            <ULink to="/compras?ver=proveedores" class="text-primary"
              >Agrégalo en Proveedores</ULink
            >
          </span>
        </template>
      </USelectMenu>
    </UFormField>

    <UFormField label="Factura o remisión" hint="Opcional">
      <UInput
        v-model="borrador.numeroFactura"
        size="lg"
        class="w-full"
        maxlength="40"
        placeholder="Por ejemplo, FE-20931"
      />
    </UFormField>

    <fieldset>
      <legend class="mb-2 text-sm font-medium text-highlighted">Cómo se paga</legend>
      <div class="grid grid-cols-2 gap-2">
        <button
          v-for="(forma, clave) in FORMAS_DE_PAGO_COMPRA"
          :key="clave"
          type="button"
          class="flex min-h-14 items-center gap-2.5 rounded-xl p-3 text-left ring-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary motion-reduce:transition-none"
          :class="
            borrador.formaPago === clave
              ? 'bg-primary/10 ring-2 ring-primary'
              : 'bg-default ring-default hover:ring-primary/50'
          "
          :aria-pressed="borrador.formaPago === clave"
          @click="elegirForma(clave)"
        >
          <UIcon
            :name="forma.icono"
            class="size-5 shrink-0"
            :class="borrador.formaPago === clave ? 'text-primary' : 'text-muted'"
          />
          <span class="min-w-0">
            <span class="block font-semibold text-highlighted">{{ forma.etiqueta }}</span>
            <span class="block text-xs leading-snug text-muted">{{ forma.ayuda }}</span>
          </span>
        </button>
      </div>
    </fieldset>

    <UFormField
      v-if="borrador.formaPago === 'credito'"
      label="Vence el"
      :help="
        borrador.venceEl
          ? textoDeVencimiento(diasHasta(borrador.venceEl))
          : 'Si no la escribes, vence a los días de plazo del proveedor.'
      "
    >
      <UInput v-model="borrador.venceEl" type="date" size="lg" class="w-full" />
    </UFormField>

    <UFormField label="Nota" hint="Opcional">
      <UInput
        v-model="borrador.notas"
        size="lg"
        class="w-full"
        maxlength="300"
        placeholder="Por ejemplo, llegó incompleta"
      />
    </UFormField>
  </div>
</template>
