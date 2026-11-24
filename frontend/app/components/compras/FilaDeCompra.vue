<!--
  Una compra en una lista: el proveedor, la factura, cuándo llegó y cuántos productos trajo, su
  total y, si debe algo, el saldo y cuándo vence. Toda la fila lleva al detalle. Con `conPagar`,
  un botón «Pagar» al lado (cuentas por pagar).
-->
<script setup>
defineProps({
  /** La compra como la manda GET /compras o /compras/por-pagar. */
  compra: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
  conPagar: { type: Boolean, default: false },
});

const emit = defineEmits({ pagar: () => true });
</script>

<template>
  <li class="flex items-center gap-3 px-4 py-3 transition hover:bg-elevated/50">
    <NuxtLink
      :to="`/compras/${compra.id}`"
      class="flex min-w-0 flex-1 items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <span class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10">
        <UIcon name="i-lucide-truck" class="size-5 text-primary" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate font-semibold text-highlighted">
          {{ compra.proveedor.nombre }}
        </span>
        <span class="block truncate text-sm text-muted">
          {{
            [
              compra.numeroFactura ? `Factura ${compra.numeroFactura}` : null,
              fechaRelativa(compra.creadoEn),
              `${compra.productos} ${compra.productos === 1 ? 'producto' : 'productos'}`,
            ]
              .filter(Boolean)
              .join(' · ')
          }}
        </span>
      </span>
      <span class="cifra shrink-0 text-right">
        <span class="block font-semibold text-highlighted">{{ formatearPesos(compra.total) }}</span>
        <span
          v-if="compra.estado !== 'pagada'"
          class="block text-xs font-medium"
          :class="compra.estado === 'vencida' ? 'text-error' : 'text-warning'"
        >
          Debe {{ formatearPesos(compra.saldo) }} · {{ textoDeVencimiento(compra.diasParaVencer) }}
        </span>
        <span v-else class="block text-xs text-muted">
          {{ compra.formaPago === 'contado' ? 'De contado' : 'Pagada' }}
        </span>
      </span>
    </NuxtLink>
    <UButton
      v-if="conPagar"
      icon="i-lucide-hand-coins"
      label="Pagar"
      color="neutral"
      variant="outline"
      class="shrink-0"
      :aria-label="`Pagarle a ${compra.proveedor.nombre}`"
      @click="emit('pagar')"
    />
  </li>
</template>
