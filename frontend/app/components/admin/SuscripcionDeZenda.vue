<!--
  Lo que hace el administrador de Zenda con el plan del negocio. Va dentro de "Tu plan de
  Zenda" en la configuración:
  - Registrar pago: el negocio pagó; el vencimiento se corre 1 mes o 1 año.
  - Corregir plan o fecha: días de cortesía o un error.
  - Suspender o quitar la suspensión a mano (pide confirmación).
  Todo queda en la auditoría. El negocio guardado sube con `guardado` para que la página y el
  aviso de arriba se pongan al día.
-->
<script setup>
const props = defineProps({
  /** Negocio de GET /negocios/actual, con su `suscripcion`. */
  negocio: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
});
const emit = defineEmits({
  /** @param {any} _negocio */
  guardado: (_negocio) => true,
});

const toast = useToast();

/** @type {import('vue').ComputedRef<import('~/utils/suscripcion.js').Suscripcion>} */
const suscripcion = computed(() => props.negocio.suscripcion);
const suspendida = computed(() => suscripcion.value.suspendidaAMano);

const registrandoPago = ref(false);
const corrigiendo = ref(false);
const confirmandoSuspension = ref(false);

/**
 * Cierra las ventanas, avisa cómo quedó el plan y lo pasa a la página.
 * @param {any} negocio
 * @param {string} titulo
 */
function alGuardar(negocio, titulo) {
  registrandoPago.value = false;
  corrigiendo.value = false;
  confirmandoSuspension.value = false;
  const { plan, venceEl } = negocio.suscripcion;
  toast.add({
    title: titulo,
    description: `${NOMBRES_PLAN[/** @type {keyof typeof NOMBRES_PLAN} */ (plan)]}, hasta el ${formatearFechaDelPlan(venceEl)}.`,
    icon: 'i-lucide-circle-check',
    color: 'success',
  });
  emit('guardado', negocio);
}

async function cambiarSuspension() {
  const suspender = !suspendida.value;
  try {
    const negocio = await useApi().patch('/negocios/actual/suscripcion', {
      suspendida: suspender,
    });
    alGuardar(negocio, suspender ? 'Cuenta suspendida' : 'Suspensión quitada');
  } catch (fallo) {
    toast.add({
      title: fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO,
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
  }
}
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <UButton
      size="lg"
      icon="i-lucide-badge-dollar-sign"
      label="Registrar pago"
      @click="registrandoPago = true"
    />
    <UButton
      size="lg"
      color="neutral"
      variant="outline"
      icon="i-lucide-calendar-cog"
      label="Corregir plan o fecha"
      @click="corrigiendo = true"
    />
    <UButton
      size="lg"
      :color="suspendida ? 'neutral' : 'error'"
      variant="ghost"
      :icon="suspendida ? 'i-lucide-rotate-ccw' : 'i-lucide-ban'"
      :label="suspendida ? 'Quitar suspensión' : 'Suspender'"
      @click="confirmandoSuspension = true"
    />

    <UModal
      v-model:open="registrandoPago"
      title="Registrar pago"
      description="El negocio pagó su plan de Zenda."
    >
      <template #body>
        <FormularioPagoSuscripcion
          :suscripcion="suscripcion"
          @guardado="(guardado) => alGuardar(guardado, 'Pago registrado')"
          @cancelar="registrandoPago = false"
        />
      </template>
    </UModal>

    <UModal
      v-model:open="corrigiendo"
      title="Corregir plan o fecha"
      description="Para un pago normal usa Registrar pago: calcula la fecha solo."
    >
      <template #body>
        <FormularioAjusteSuscripcion
          :suscripcion="suscripcion"
          @guardado="(guardado) => alGuardar(guardado, 'Plan corregido')"
          @cancelar="corrigiendo = false"
        />
      </template>
    </UModal>

    <UModal
      v-model:open="confirmandoSuspension"
      :title="suspendida ? '¿Quitar la suspensión?' : '¿Suspender la cuenta?'"
      :description="
        suspendida
          ? 'El negocio vuelve a entrar si su plan está al día. Si ya venció, registra el pago.'
          : 'Nadie del negocio podrá ingresar, aunque su plan no haya vencido. Solo tú podrás entrar. No se borra nada.'
      "
    >
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            size="lg"
            label="Cancelar"
            @click="confirmandoSuspension = false"
          />
          <UButton
            size="lg"
            :color="suspendida ? 'primary' : 'error'"
            :icon="suspendida ? 'i-lucide-rotate-ccw' : 'i-lucide-ban'"
            :label="suspendida ? 'Sí, quitarla' : 'Sí, suspender'"
            loading-auto
            @click="cambiarSuspension"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
