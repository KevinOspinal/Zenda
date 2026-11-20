<!--
  "Tu plan" en la configuración: el plan de Zenda del negocio, si paga mensual o anual, hasta
  cuándo está pagado y en qué estado está. El dueño no lo cambia: tiene un botón para
  escribirle a Zenda por WhatsApp. Lo que puede hacer el administrador de Zenda (registrar un
  pago, corregir o suspender) va en el espacio `acciones`.
-->
<script setup>
const props = defineProps({
  /** Negocio de GET /negocios/actual, con su `suscripcion`. */
  negocio: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
});

const sesion = useSesionStore();

/** @type {import('vue').ComputedRef<import('~/utils/suscripcion.js').Suscripcion>} */
const suscripcion = computed(() => props.negocio.suscripcion);
const enPrueba = computed(() => suscripcion.value.plan === 'prueba');

/** "Hasta el 19 de diciembre", o cuándo venció si ya pasó. */
const vigencia = computed(() => {
  const fecha = formatearFechaDelPlan(suscripcion.value.venceEl);
  if (suscripcion.value.diasRestantes < 0) return `Venció el ${fecha}`;
  return enPrueba.value ? `Prueba gratis hasta el ${fecha}` : `Pagado hasta el ${fecha}`;
});

const enlace = computed(() =>
  enlaceWhatsAppZenda(props.negocio, enPrueba.value ? 'elegir' : 'renovar'),
);
</script>

<template>
  <section class="space-y-4 rounded-xl bg-default p-5 ring-1 ring-default">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-highlighted">Tu plan de Zenda</h2>
        <p class="text-sm text-muted">{{ vigencia }}</p>
      </div>
      <ChipEstado :apariencia="ESTADOS_SUSCRIPCION[suscripcion.estado]" />
    </div>

    <dl class="grid gap-3 sm:grid-cols-2">
      <div>
        <dt class="text-sm text-muted">Plan</dt>
        <dd class="font-medium text-highlighted">{{ NOMBRES_PLAN[suscripcion.plan] }}</dd>
      </div>
      <div v-if="suscripcion.cicloPago">
        <dt class="text-sm text-muted">Pago</dt>
        <dd class="font-medium text-highlighted">{{ NOMBRES_CICLO[suscripcion.cicloPago] }}</dd>
      </div>
    </dl>

    <p v-if="suscripcion.suspendidaAMano" class="text-sm text-error">
      Zenda suspendió esta cuenta: nadie del negocio puede ingresar hasta que se reactive.
    </p>

    <slot name="acciones">
      <div v-if="sesion.rol !== 'administrador_zenda'" class="flex flex-wrap items-center gap-3">
        <UButton
          :to="enlace"
          target="_blank"
          icon="i-lucide-message-circle"
          :label="enPrueba ? 'Elegir mi plan' : 'Renovar o cambiar de plan'"
          size="lg"
        />
        <p class="text-sm text-muted">WhatsApp {{ WHATSAPP_ZENDA.visible }}</p>
      </div>
    </slot>
  </section>
</template>
