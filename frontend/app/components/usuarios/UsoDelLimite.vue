<!--
  Cuántos usuarios del límite del plan están usados: "4 de 10 usuarios del plan". Cuentan los
  activos con rol dueño, administrador, cajero o mesero (la cocina y los domiciliarios no). Si
  está lleno se ve en amarillo y dice qué se puede hacer; sin límite, "Usuarios ilimitados".
  Un supermercado no tiene meseros ni cocina: su ayuda no los nombra.
-->
<script setup>
const props = defineProps({
  /** De usoDelLimite (utils/usuarios.js). */
  uso: {
    type: /** @type {import('vue').PropType<{ usados: number, limite: number | null,
      lleno: boolean }>} */ (Object),
    required: true,
  },
});

const texto = computed(() =>
  props.uso.limite === null
    ? `${props.uso.usados} usuarios · sin límite`
    : `${props.uso.usados} de ${props.uso.limite} usuarios del plan`,
);
const sesion = useSesionStore();
const ayuda = computed(() => {
  if (!sesion.esRestaurante) {
    return props.uso.lleno
      ? 'El plan llegó a su límite. Desactiva una cuenta o amplía el plan para sumar otra.'
      : 'Cuentan los activos con rol dueño, administrador o cajero.';
  }
  return props.uso.lleno
    ? 'El plan llegó a su límite: solo puedes crear cuentas de cocina. Desactiva una o amplía el plan para sumar otra.'
    : 'Cuentan los activos con rol dueño, administrador, cajero o mesero. La cocina y los domiciliarios no cuentan.';
});
</script>

<template>
  <UTooltip :text="ayuda" :content="{ side: 'bottom' }">
    <p
      tabindex="0"
      class="cifra inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 text-sm font-medium ring-1 focus-visible:outline-2 focus-visible:outline-primary"
      :class="
        uso.lleno
          ? 'bg-warning-50 text-warning-800 ring-warning-200 dark:bg-warning-400/10 dark:text-warning-200 dark:ring-warning-400/25'
          : 'bg-elevated text-toned ring-default'
      "
      :aria-label="`${texto}. ${ayuda}`"
    >
      <UIcon :name="uso.lleno ? 'i-lucide-circle-alert' : 'i-lucide-users'" class="size-4" />
      {{ texto }}
      <span v-if="uso.lleno" class="font-semibold">· Lleno</span>
    </p>
  </UTooltip>
</template>
