<!--
  "Tu plan" en la configuración: el plan de Zenda del negocio (o el que prueba), si paga
  mensual o anual, cuánto paga, hasta cuándo está pagado, en qué estado está y qué incluye
  (sus módulos y su límite de usuarios). El dueño no lo cambia: tiene un botón para escribirle
  a Zenda por WhatsApp. Lo que puede hacer el administrador de Zenda (registrar un pago,
  corregir, personalizar o suspender) va en el espacio `acciones`.
-->
<script setup>
const props = defineProps({
  /** Negocio de GET /negocios/actual, con su `suscripcion`. */
  negocio: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
  /** En la ficha de la consola de Zenda: se habla del negocio ("Plan que prueba"). */
  enLaConsola: { type: Boolean, default: false },
});

const sesion = useSesionStore();
/** Zenda o SuperZenda, según el tipo del negocio. */
const marca = computed(() => marcaDelNicho(props.negocio.tipoNegocio));

/** @type {import('vue').ComputedRef<import('~/utils/suscripcion.js').Suscripcion>} */
const suscripcion = computed(() => props.negocio.suscripcion);
const enPrueba = computed(() => suscripcion.value.enPrueba);

/** "$120.000 al mes" o "$1.200.000 al año" (en la prueba, lo que pagaría al mes). */
const valor = computed(
  () =>
    `${formatearPesos(suscripcion.value.precio)} ${suscripcion.value.cicloPago === 'anual' ? 'al año' : 'al mes'}`,
);

/** Hasta cuándo va, con los días que quedan o hasta cuándo puede pagar. */
const vigencia = computed(() =>
  vigenciaDelPlan(suscripcion.value, undefined, { deUnNegocio: props.enLaConsola }),
);

const enlace = computed(() =>
  enlaceWhatsAppZenda(props.negocio, enPrueba.value ? 'elegir' : 'renovar'),
);
</script>

<template>
  <section class="space-y-4 rounded-xl bg-default p-5 ring-1 ring-default">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-highlighted">
          {{ enLaConsola ? `Plan de ${marca}` : `Tu plan de ${marca}` }}
        </h2>
        <p class="text-sm text-muted">{{ vigencia }}</p>
      </div>
      <ChipEstado :apariencia="ESTADOS_SUSCRIPCION[suscripcion.estado]" />
    </div>

    <dl class="grid gap-3 sm:grid-cols-3">
      <div>
        <dt class="text-sm text-muted">
          {{ enPrueba ? (enLaConsola ? 'Plan que prueba' : 'Plan que pruebas') : 'Plan' }}
        </dt>
        <dd class="font-medium text-highlighted">{{ suscripcion.nombrePlan }}</dd>
      </div>
      <div v-if="suscripcion.cicloPago">
        <dt class="text-sm text-muted">Pago</dt>
        <dd class="font-medium text-highlighted">{{ NOMBRES_CICLO[suscripcion.cicloPago] }}</dd>
      </div>
      <div>
        <dt class="text-sm text-muted">Valor</dt>
        <dd class="font-medium text-highlighted tabular-nums">{{ valor }}</dd>
      </div>
    </dl>

    <!-- Sin módulos (un API de antes de los planes), no se lista nada. -->
    <QueIncluyeElPlan
      v-if="Array.isArray(negocio.modulos)"
      :modulos="negocio.modulos"
      :max-usuarios="negocio.maxUsuarios ?? null"
      :tipo-negocio="negocio.tipoNegocio"
    />

    <p v-if="suscripcion.suspendidaAMano" class="text-sm text-error">
      Zenda suspendió esta cuenta: nadie del negocio puede ingresar hasta que se reactive.
    </p>

    <slot name="acciones">
      <div
        v-if="!enLaConsola && sesion.rol !== 'administrador_zenda'"
        class="flex flex-wrap items-center gap-3"
      >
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
