<!--
  El saldo a favor de un cambio dentro del cobro de la caja rápida (CobroRapido): cuánto del
  saldo se usa en esta venta, cuánto falta por cobrar y, si el saldo es mayor, cuánto se le
  devuelve al cliente.
-->
<script setup>
defineProps({
  /** El saldo a favor (stores/cambio.js). */
  saldo: {
    type: /** @type {import('vue').PropType<{ numeros: number[], valor: any }>} */ (Object),
    required: true,
  },
  /** Cómo queda la venta con el saldo (cuentaDelCambio). */
  cuenta: {
    type: /** @type {import('vue').PropType<ReturnType<typeof cuentaDelCambio>>} */ (Object),
    required: true,
  },
});
</script>

<template>
  <dl class="cifra space-y-1 border-t border-default pt-3 text-start text-sm">
    <div class="flex items-baseline justify-between gap-3">
      <dt class="flex items-center gap-1.5 text-muted">
        <UIcon name="i-lucide-undo-2" class="size-4 shrink-0" />
        Saldo a favor · Devolución No.
        {{ saldo.numeros.map(numeroDeDevolucion).join(', ') }}
      </dt>
      <dd class="font-semibold text-success">−{{ formatearPesos(cuenta.aplicado) }}</dd>
    </div>
    <div class="flex items-baseline justify-between gap-3 text-base">
      <dt class="font-medium text-highlighted">Por cobrar</dt>
      <dd class="font-bold text-highlighted">{{ formatearPesos(cuenta.porCobrar) }}</dd>
    </div>
    <div
      v-if="cuenta.aDevolver.greaterThan(0)"
      class="flex items-baseline justify-between gap-3 text-base"
    >
      <dt class="font-medium text-highlighted">Devuélvele</dt>
      <dd class="font-bold text-success">{{ formatearPesos(cuenta.aDevolver) }}</dd>
    </div>
  </dl>
</template>
