<!--
  El aviso de la caja rápida cuando hay un cambio en curso (stores/cambio.js): el cliente
  devolvió productos y su saldo a favor espera la venta de lo que se lleva. Al cobrarla, el
  saldo entra como parte del pago (CobroRapido).
  Si al final no se lleva nada, "Entregar en efectivo" borra el saldo: se le da el efectivo,
  que ya salió del cajón con la devolución. Pide confirmarlo, para no borrarlo por error.
-->
<script setup>
const cambio = useCambioStore();
const toast = useToast();

const confirmando = ref(false);
watch(
  () => cambio.saldo,
  () => (confirmando.value = false),
);

const numeros = computed(() => cambio.saldo?.numeros.map(numeroDeDevolucion).join(', ') ?? '');

function entregar() {
  const valor = cambio.saldo?.valor;
  cambio.entregarEnEfectivo();
  toast.add({
    title: `Entrégale ${formatearPesos(valor ?? 0)} en efectivo`,
    description: 'El saldo a favor quedó entregado.',
    icon: 'i-lucide-banknote',
    color: 'success',
  });
}

const acciones = computed(() =>
  confirmando.value
    ? [
        {
          label: 'Sí, ya se lo entregué',
          color: 'primary',
          icon: 'i-lucide-check',
          onClick: entregar,
        },
        {
          label: 'No',
          color: 'neutral',
          variant: 'ghost',
          onClick: () => (confirmando.value = false),
        },
      ]
    : [
        {
          label: 'Entregar en efectivo',
          color: 'neutral',
          variant: 'outline',
          icon: 'i-lucide-banknote',
          onClick: () => (confirmando.value = true),
        },
      ],
);
</script>

<template>
  <UAlert
    v-if="cambio.saldo"
    color="primary"
    variant="subtle"
    icon="i-lucide-undo-2"
    :title="`Cambio: saldo a favor de ${formatearPesos(cambio.saldo.valor)}`"
    :description="
      confirmando
        ? `¿Le entregaste ${formatearPesos(cambio.saldo.valor)} en efectivo? El saldo se borra.`
        : `Devolución No. ${numeros}. Escanea lo que se lleva y cobra: el saldo entra como parte del pago.`
    "
    :actions="acciones"
    role="status"
    aria-live="polite"
  />
</template>
