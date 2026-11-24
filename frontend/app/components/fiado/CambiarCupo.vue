<!--
  Cambiar cuánto se le fía a un cliente (solo la gerencia). Se escribe el cupo nuevo o se le
  quita el fiado (lo que ya debe no cambia: se sigue cobrando). PATCH /fiado/:id/cupo; queda en
  la auditoría con el cupo anterior y el nuevo.
-->
<script setup>
const props = defineProps({
  /** La cuenta del cliente: { id, nombre, cupoFiado, saldoFiado }. */
  cuenta: {
    type: /** @type {import('vue').PropType<import('~/utils/fiado.js').CuentaDeFiado>} */ (Object),
    required: true,
  },
});

const emit = defineEmits({
  /** @param {import('~/utils/fiado.js').CuentaDeFiado} _cuenta */
  guardado: (_cuenta) => true,
  cancelar: () => true,
});

const toast = useToast();
const cupo = ref(props.cuenta.cupoFiado ? montoComoTexto(props.cuenta.cupoFiado) : '');
const guardando = ref(false);
const error = ref('');

const valido = computed(() => esMontoValido(cupo.value));

/** @param {string | null} nuevo El cupo, o null para no fiarle más. */
async function guardar(nuevo) {
  guardando.value = true;
  error.value = '';
  try {
    const cuenta = await useApi().patch(`/fiado/${props.cuenta.id}/cupo`, { cupo: nuevo });
    toast.add({
      title: nuevo === null ? 'Ya no se le fía' : `Cupo de ${formatearPesos(nuevo)}`,
      description: props.cuenta.nombre,
      icon: 'i-lucide-circle-check',
      color: 'success',
    });
    emit('guardado', cuenta);
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  } finally {
    guardando.value = false;
  }
}
</script>

<template>
  <form class="space-y-3 rounded-xl p-4 ring-1 ring-default" @submit.prevent="guardar(cupo)">
    <CampoDinero v-model="cupo" etiqueta="Cupo de fiado" autofocus />
    <p class="text-sm text-muted">Lo máximo que puede deber. Con $ 0 no se le fía nada más.</p>
    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="error"
      role="alert"
    />
    <div class="flex flex-wrap justify-end gap-2">
      <UButton
        v-if="cuenta.cupoFiado !== null"
        color="error"
        variant="ghost"
        label="Quitar el fiado"
        :disabled="guardando"
        @click="guardar(null)"
      />
      <UButton
        color="neutral"
        variant="ghost"
        label="Cancelar"
        :disabled="guardando"
        @click="emit('cancelar')"
      />
      <UButton type="submit" label="Guardar cupo" :loading="guardando" :disabled="!valido" />
    </div>
  </form>
</template>
