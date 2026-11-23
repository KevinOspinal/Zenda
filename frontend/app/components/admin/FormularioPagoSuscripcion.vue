<!--
  Registrar que el negocio pagó su plan de Zenda (solo el administrador de Zenda): el plan (del
  catálogo de GET /planes, con su precio), si es mensual o anual y una nota opcional (cómo y
  cuánto pagó, para la auditoría). El backend corre el vencimiento 1 mes o 1 año, saca al
  negocio de la prueba y, si la cuenta estaba suspendida, la reactiva.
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

// El negocio de la sesión o, en la consola, el de la ficha (ver useDestinoDelPlan).
const destino = useDestinoDelPlan();
const catalogo = destino.catalogo;
catalogo.cargar();

const datos = reactive({
  // Por defecto, el plan que tiene (o el que prueba) y su ciclo; en la prueba, mensual.
  plan: props.suscripcion.plan,
  cicloPago: /** @type {'mensual' | 'anual'} */ (props.suscripcion.cicloPago ?? 'mensual'),
  nota: '',
});

/**
 * Los planes del catálogo con lo que vale cada uno en el ciclo elegido. Si el negocio tiene un
 * plan que ya no se ofrece, también sale: lo puede renovar.
 */
const opcionesPlan = computed(() => {
  const opciones = catalogo.planes.map((plan) => ({
    value: plan.clave,
    label: plan.nombre,
    description: `${formatearPesos(datos.cicloPago === 'anual' ? plan.precioAnual : plan.precioMensual)} ${datos.cicloPago === 'anual' ? 'al año' : 'al mes'}`,
  }));
  if (!opciones.some((opcion) => opcion.value === props.suscripcion.plan)) {
    opciones.push({
      value: props.suscripcion.plan,
      label: props.suscripcion.nombrePlan,
      description: 'Ya no se ofrece',
    });
  }
  return opciones;
});

const OPCIONES_CICLO = [
  { value: 'mensual', label: 'Mensual', description: 'Suma 1 mes' },
  { value: 'anual', label: 'Anual', description: 'Suma 1 año' },
];

const esquema = z.object({
  plan: z.string().min(1, 'Elige el plan'),
  cicloPago: z.enum(['mensual', 'anual']),
  nota: z.string().trim().max(200, 'Máximo 200 caracteres'),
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
    const negocio = await destino.registrarPago({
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
      <div v-if="catalogo.estadoCarga === 'cargando'" class="grid gap-2 sm:grid-cols-3">
        <USkeleton v-for="n in 3" :key="n" class="h-16 rounded-lg" />
      </div>
      <UAlert
        v-else-if="catalogo.estadoCarga === 'error'"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        title="No se pudieron cargar los planes."
        :actions="[{ label: 'Reintentar', onClick: () => catalogo.cargar() }]"
      />
      <URadioGroup
        v-else
        v-model="datos.plan"
        :items="opcionesPlan"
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

    <UFormField label="Nota" name="nota" hint="Opcional" help="Por ejemplo: Nequi, $120.000">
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
