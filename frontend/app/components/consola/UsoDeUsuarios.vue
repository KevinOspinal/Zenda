<!--
  Cuántos usuarios usa un negocio de su límite: "4 de 10" con una barra. Lleno, la barra se pone
  ámbar (solo puede crear cuentas de cocina); pasado del límite (Zenda se lo bajó), roja, con un
  aviso en texto (el color nunca va solo). Ilimitados, sin barra.
-->
<script setup>
const props = defineProps({
  usuarios: {
    type: /** @type {import('vue').PropType<{ usados: number, limite: number | null }>} */ (Object),
    required: true,
  },
  /** Con la explicación debajo (en la ficha). */
  detallado: { type: Boolean, default: false },
});

const uso = computed(() => usoDeUsuarios(props.usuarios));
const color = computed(() => {
  if (uso.value.pasado) return 'error';
  return uso.value.lleno ? 'warning' : 'primary';
});
</script>

<template>
  <div class="space-y-1.5">
    <p class="flex items-center gap-1.5 text-sm">
      <UIcon name="i-lucide-users" class="size-4 shrink-0 text-muted" />
      <span class="font-medium text-highlighted tabular-nums">{{ uso.texto }}</span>
      <span v-if="uso.pasado" class="text-xs font-medium text-error">· pasado del límite</span>
      <span v-else-if="uso.lleno" class="text-xs font-medium text-warning">· lleno</span>
    </p>
    <UProgress
      v-if="usuarios.limite !== null"
      :model-value="uso.porcentaje"
      :color="color"
      size="xs"
      :aria-label="`Usuarios: ${uso.texto}`"
    />
    <p v-if="detallado" class="text-xs text-pretty text-muted">
      Cuentan dueño, administrador, cajero y mesero activos.
      <template v-if="uso.pasado">
        Nadie pierde el acceso, pero no puede crear más hasta quedar dentro del límite.
      </template>
      <template v-else-if="uso.lleno">Solo puede crear cuentas de cocina.</template>
    </p>
  </div>
</template>
