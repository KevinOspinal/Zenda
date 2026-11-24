<!--
  Pagarle o abonarle a un proveedor una compra a crédito: cuánto (propone todo lo que se debe),
  con qué y una nota. El pago no pasa de lo que se debe (también lo revisa el API) y queda en
  la auditoría. Si se paga con el efectivo de una caja, se recuerda registrarlo como egreso.
-->
<script setup>
const props = defineProps({
  /** La compra: { id, saldo, numeroFactura, proveedor: { nombre } }. */
  compra: { type: /** @type {import('vue').PropType<any>} */ (Object), default: null },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });
const emit = defineEmits({
  /**
   * Se pagó: la compra con su saldo nuevo, como la respondió el API.
   * @param {any} _compra
   */
  pagada: (_compra) => true,
});
const toast = useToast();

const monto = ref('');
const metodo = ref('transferencia');
const nota = ref('');
const pagando = ref(false);
const error = ref('');

watch(
  abierto,
  (estaAbierto) => {
    if (!estaAbierto || !props.compra) return;
    monto.value = montoComoTexto(props.compra.saldo);
    metodo.value = 'transferencia';
    nota.value = '';
    error.value = '';
  },
  { immediate: true },
);

const problema = computed(() =>
  props.compra && monto.value ? problemaDelPagoAProveedor(monto.value, props.compra.saldo) : null,
);
const queda = computed(() =>
  props.compra && monto.value && !problema.value
    ? aDecimal(props.compra.saldo).minus(monto.value)
    : null,
);

async function pagar() {
  if (!monto.value || problema.value) return;
  pagando.value = true;
  error.value = '';
  try {
    const actualizada = await useApi().post(`/compras/${props.compra.id}/pagos`, {
      monto: monto.value,
      metodo: metodo.value,
      ...(nota.value.trim() ? { nota: nota.value.trim() } : {}),
    });
    toast.add({
      title: actualizada.estado === 'pagada' ? 'Compra pagada' : 'Abono registrado',
      description:
        actualizada.estado === 'pagada'
          ? `${props.compra.proveedor.nombre} ya no tiene saldo en esta compra.`
          : `Quedan ${formatearPesos(actualizada.saldo)} por pagar.`,
      icon: 'i-lucide-circle-check',
      color: 'success',
    });
    emit('pagada', actualizada);
    abierto.value = false;
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  } finally {
    pagando.value = false;
  }
}
</script>

<template>
  <UModal
    v-model:open="abierto"
    :title="`Pagarle a ${compra?.proveedor.nombre ?? ''}`"
    :description="
      compra
        ? `${compra.numeroFactura ? `Factura ${compra.numeroFactura} · ` : ''}Se deben ${formatearPesos(compra.saldo)}`
        : ''
    "
  >
    <template #body>
      <form v-if="compra" class="space-y-5" @submit.prevent="pagar">
        <UFormField
          label="Cuánto se paga"
          :error="problema ?? undefined"
          :hint="queda && !queda.isZero() ? `Quedan ${formatearPesos(queda)}` : undefined"
          required
        >
          <CampoDinero v-model="monto" autofocus />
        </UFormField>
        <UFormField label="Con qué">
          <URadioGroup
            v-model="metodo"
            :items="METODOS_PAGO_PROVEEDOR"
            orientation="horizontal"
            variant="card"
            :ui="{ fieldset: 'flex-wrap gap-2', item: 'min-h-11 items-center' }"
          />
        </UFormField>
        <UFormField label="Nota" hint="Opcional">
          <UInput
            v-model="nota"
            size="lg"
            class="w-full"
            maxlength="200"
            placeholder="Por ejemplo, el número de la transferencia"
          />
        </UFormField>
        <UAlert
          v-if="metodo === 'efectivo'"
          color="info"
          variant="subtle"
          icon="i-lucide-info"
          title="Si sale del cajón de una caja, regístralo también como egreso en esa caja."
        />
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="error"
          role="alert"
        />
        <button type="submit" class="hidden" tabindex="-1" aria-hidden="true" />
      </form>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          size="lg"
          label="Cancelar"
          @click="abierto = false"
        />
        <UButton
          size="lg"
          icon="i-lucide-hand-coins"
          :label="queda?.isZero() ? 'Pagar todo' : 'Registrar abono'"
          :loading="pagando"
          :disabled="!monto || Boolean(problema)"
          @click="pagar"
        />
      </div>
    </template>
  </UModal>
</template>
