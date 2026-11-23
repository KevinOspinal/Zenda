<!--
  Corregir a mano el plan de Zenda del negocio (solo el administrador de Zenda): el plan (del
  catálogo de GET /planes), si está en prueba, si es mensual o anual y el último día pagado.
  Sirve para dar días de cortesía, cambiar el plan que prueba o corregir un error; para un pago
  normal está "Registrar pago", que calcula la fecha. Solo se envía lo que cambió. Queda en la
  auditoría.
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

// El negocio de la sesión o, en la consola, el de la ficha (ver useDestinoDelPlan).
const destino = useDestinoDelPlan();
const catalogo = destino.catalogo;
catalogo.cargar();

/** Los planes del catálogo, más el que tiene el negocio si ya no se ofrece. */
const opcionesPlan = computed(() => {
  const opciones = catalogo.planes.map((plan) => ({ value: plan.clave, label: plan.nombre }));
  if (!opciones.some((opcion) => opcion.value === props.suscripcion.plan)) {
    opciones.push({ value: props.suscripcion.plan, label: props.suscripcion.nombrePlan });
  }
  return opciones;
});
const OPCIONES_CICLO = [
  { value: 'mensual', label: 'Mensual' },
  { value: 'anual', label: 'Anual' },
];

const esquema = z.object({
  plan: z.string().min(1, 'Elige el plan'),
  enPrueba: z.boolean(),
  cicloPago: z.enum(['mensual', 'anual']),
  venceEl: z.iso.date('Elige una fecha'),
});

const datos = reactive({
  plan: props.suscripcion.plan,
  enPrueba: props.suscripcion.enPrueba,
  cicloPago: props.suscripcion.cicloPago ?? 'mensual',
  venceEl: props.suscripcion.venceEl,
});
const error = ref('');

/** Lo que cambió, como lo recibe PATCH /negocios/actual/suscripcion. */
const cambios = computed(() => {
  /** @type {{ plan?: string, enPrueba?: boolean, cicloPago?: string, venceEl?: string }} */
  const cambiado = {};
  if (datos.plan !== props.suscripcion.plan) cambiado.plan = datos.plan;
  if (datos.enPrueba) {
    // Volver a la prueba borra el ciclo de pago (lo hace el backend).
    if (!props.suscripcion.enPrueba) cambiado.enPrueba = true;
  } else if (props.suscripcion.enPrueba || datos.cicloPago !== props.suscripcion.cicloPago) {
    // Dar un ciclo saca al negocio de la prueba.
    cambiado.cicloPago = datos.cicloPago;
  }
  if (datos.venceEl !== props.suscripcion.venceEl) cambiado.venceEl = datos.venceEl;
  return cambiado;
});
const hayCambios = computed(() => Object.keys(cambios.value).length > 0);

async function guardar() {
  error.value = '';
  try {
    emit('guardado', await destino.ajustar(cambios.value));
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  }
}
</script>

<template>
  <UForm :schema="esquema" :state="datos" class="space-y-5" @submit="guardar">
    <UFormField
      label="Plan"
      name="plan"
      :help="
        datos.plan !== suscripcion.plan
          ? 'El límite de usuarios y el precio vuelven a los del plan nuevo. Los módulos agregados o quitados se conservan si el plan nuevo no los trae.'
          : undefined
      "
    >
      <USelect
        v-model="datos.plan"
        :items="opcionesPlan"
        :loading="catalogo.estadoCarga === 'cargando'"
        size="lg"
        class="w-full"
      />
    </UFormField>

    <UFormField name="enPrueba">
      <USwitch
        v-model="datos.enPrueba"
        label="En prueba gratis"
        description="Prueba el plan sin pagar. Al apagarlo, elige si paga mensual o anual."
        size="lg"
      />
    </UFormField>

    <UFormField v-if="!datos.enPrueba" label="Pago" name="cicloPago">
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
