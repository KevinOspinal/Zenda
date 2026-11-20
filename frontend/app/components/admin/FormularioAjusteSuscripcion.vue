<!--
  Corregir a mano el plan de Zenda del negocio (solo el administrador de Zenda): el plan, si es
  mensual o anual y el último día pagado. Sirve para dar días de cortesía o corregir un error;
  para un pago normal está "Registrar pago", que calcula la fecha. Solo se envía lo que cambió.
  Queda en la auditoría.
-->
<script setup>
import { z } from 'zod';

const props = defineProps({
  /** `suscripcion` del negocio (GET /negocios/actual). */
  suscripcion: {
    type: /** @type {import('vue').PropType<import('~/utils/suscripcion.js').Suscripcion>} */ (
      Object
    ),
    required: true,
  },
});
const emit = defineEmits({
  /** @param {any} _negocio El negocio con la suscripción corregida. */
  guardado: (_negocio) => true,
  cancelar: () => true,
});

const PLANES = /** @type {const} */ (['prueba', 'esencial', 'restaurante', 'pro']);
const OPCIONES_PLAN = PLANES.map((plan) => ({ value: plan, label: NOMBRES_PLAN[plan] }));
const OPCIONES_CICLO = [
  { value: 'mensual', label: 'Mensual' },
  { value: 'anual', label: 'Anual' },
];

const esquema = z.object({
  plan: z.enum(PLANES),
  cicloPago: z.enum(['mensual', 'anual']),
  venceEl: z.iso.date('Elige una fecha'),
});

const datos = reactive({
  plan: props.suscripcion.plan,
  cicloPago: props.suscripcion.cicloPago ?? 'mensual',
  venceEl: props.suscripcion.venceEl,
});
const error = ref('');

/** Lo que cambió, como lo recibe PATCH /negocios/actual/suscripcion. */
const cambios = computed(() => {
  /** @type {{ plan?: string, cicloPago?: string, venceEl?: string }} */
  const cambiado = {};
  if (datos.plan !== props.suscripcion.plan) cambiado.plan = datos.plan;
  // En la prueba no hay ciclo de pago: el backend lo borra.
  if (datos.plan !== 'prueba' && datos.cicloPago !== props.suscripcion.cicloPago) {
    cambiado.cicloPago = datos.cicloPago;
  }
  if (datos.venceEl !== props.suscripcion.venceEl) cambiado.venceEl = datos.venceEl;
  return cambiado;
});
const hayCambios = computed(() => Object.keys(cambios.value).length > 0);

async function guardar() {
  error.value = '';
  try {
    emit('guardado', await useApi().patch('/negocios/actual/suscripcion', cambios.value));
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  }
}
</script>

<template>
  <UForm :schema="esquema" :state="datos" class="space-y-5" @submit="guardar">
    <UFormField label="Plan" name="plan">
      <USelect v-model="datos.plan" :items="OPCIONES_PLAN" size="lg" class="w-full" />
    </UFormField>

    <UFormField v-if="datos.plan !== 'prueba'" label="Pago" name="cicloPago">
      <USelect v-model="datos.cicloPago" :items="OPCIONES_CICLO" size="lg" class="w-full" />
    </UFormField>

    <UFormField
      label="Último día pagado"
      name="venceEl"
      help="Hasta ese día funciona normal; después tiene 3 días de gracia antes de suspenderse."
    >
      <UInput v-model="datos.venceEl" type="date" size="lg" class="w-full" />
    </UFormField>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="error"
      role="alert"
    />

    <div class="flex justify-end gap-2">
      <UButton
        color="neutral"
        variant="ghost"
        size="lg"
        label="Cancelar"
        @click="emit('cancelar')"
      />
      <UButton
        type="submit"
        size="lg"
        loading-auto
        icon="i-lucide-check"
        label="Guardar"
        :disabled="!hayCambios"
      />
    </div>
  </UForm>
</template>
