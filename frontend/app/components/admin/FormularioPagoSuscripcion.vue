<!--
  Registrar que el negocio pagó su plan de Zenda (solo el administrador de Zenda): el plan, si
  es mensual o anual y una nota opcional (cómo y cuánto pagó, para la auditoría). El backend
  corre el vencimiento 1 mes o 1 año y, si la cuenta estaba suspendida, la reactiva.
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
  /** @param {any} _negocio El negocio con la suscripción al día. */
  guardado: (_negocio) => true,
  cancelar: () => true,
});

const PLANES_PAGADOS = /** @type {const} */ (['esencial', 'restaurante', 'pro']);
const OPCIONES_PLAN = PLANES_PAGADOS.map((plan) => ({ value: plan, label: NOMBRES_PLAN[plan] }));
const OPCIONES_CICLO = [
  { value: 'mensual', label: 'Mensual', description: 'Suma 1 mes' },
  { value: 'anual', label: 'Anual', description: 'Suma 1 año' },
];

const esquema = z.object({
  plan: z.enum(PLANES_PAGADOS),
  cicloPago: z.enum(['mensual', 'anual']),
  nota: z.string().trim().max(200, 'Máximo 200 caracteres'),
});

const datos = reactive({
  // Por defecto, el plan y el ciclo que ya tiene; si está en prueba, Restaurante mensual.
  plan: props.suscripcion.plan === 'prueba' ? 'restaurante' : props.suscripcion.plan,
  cicloPago: props.suscripcion.cicloPago ?? 'mensual',
  nota: '',
});
const error = ref('');

/** Desde cuándo se cuenta lo pagado (la fecha nueva la calcula el backend). */
const desdeCuando = computed(() =>
  diaEnColombia() > props.suscripcion.graciaHasta
    ? 'La cuenta está suspendida por falta de pago: el tiempo pagado se cuenta desde hoy.'
    : `Se suma al vencimiento actual, el ${formatearFechaDelPlan(props.suscripcion.venceEl)}.`,
);

async function guardar() {
  error.value = '';
  const nota = datos.nota.trim();
  try {
    const negocio = await useApi().post('/negocios/actual/suscripcion/pagos', {
      plan: datos.plan,
      cicloPago: datos.cicloPago,
      ...(nota ? { nota } : {}),
    });
    emit('guardado', negocio);
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  }
}
</script>

<template>
  <UForm :schema="esquema" :state="datos" class="space-y-5" @submit="guardar">
    <UFormField label="Plan" name="plan">
      <URadioGroup
        v-model="datos.plan"
        :items="OPCIONES_PLAN"
        variant="card"
        orientation="horizontal"
        class="w-full"
      />
    </UFormField>

    <UFormField label="Pago" name="cicloPago">
      <URadioGroup
        v-model="datos.cicloPago"
        :items="OPCIONES_CICLO"
        variant="card"
        orientation="horizontal"
        class="w-full"
      />
    </UFormField>

    <UFormField label="Nota" name="nota" hint="Opcional" help="Por ejemplo: Nequi, $139.000">
      <UInput v-model="datos.nota" size="lg" class="w-full" maxlength="200" />
    </UFormField>

    <p class="rounded-xl bg-primary/10 px-4 py-3 text-sm text-default">{{ desdeCuando }}</p>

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
      <UButton type="submit" size="lg" loading-auto icon="i-lucide-check" label="Registrar pago" />
    </div>
  </UForm>
</template>
