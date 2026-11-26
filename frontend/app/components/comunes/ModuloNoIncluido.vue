<!--
  "Esto viene en el plan…": lo que se ve en lugar de una pantalla cuyo módulo no trae el plan
  del negocio (la navegación ya no la muestra; se llega por un enlace o porque Zenda apagó el
  módulo mientras se veía). Dice qué es el módulo y en qué plan viene (el más sencillo del
  catálogo que lo trae; si su plan ya lo trae y Zenda se lo quitó, solo que no viene en su
  plan), y qué hacer según quién lo ve:
  Va dentro de SegunElPlan (app.vue) y, con `en-ventana`, en una ventana sobre la pantalla
  (por ejemplo, al tocar "Descargar Excel" en un plan que no lo trae).
  - El dueño: escribirle a Zenda por WhatsApp con el mensaje listo.
  - El administrador de Zenda: ir al plan del negocio, donde lo enciende.
  - Los demás: pedírselo al dueño.
  Nada se borra al apagar un módulo: si se vuelve a encender, todo está como estaba.
-->
<script setup>
const props = defineProps({
  /** Clave del módulo que falta (utils/modulos.js). */
  modulo: {
    type: /** @type {import('vue').PropType<import('~/utils/modulos.js').ClaveModulo>} */ (String),
    required: true,
  },
  /** Ícono del módulo, si no es el de una sección del menú. */
  icono: { type: String, default: '' },
  /** Dentro de una ventana: sin marco propio, y "Ahora no" la cierra (en vez de ir al inicio). */
  enVentana: { type: Boolean, default: false },
});
const emit = defineEmits({
  /** Quien lo ve dijo "Ahora no" (solo en una ventana). */
  cerrar: () => true,
});

const sesion = useSesionStore();
const catalogo = usePlanesStore();
// Si no carga (sin conexión), la tarjeta igual dice qué falta, sin el nombre del plan.
catalogo.cargar();

const idTitulo = useId();
const nombre = computed(() => nombreDelModulo(props.modulo));
const iconoDelModulo = computed(
  () =>
    props.icono ||
    SECCIONES.find((seccion) => seccion.modulo === props.modulo)?.icono ||
    'i-lucide-lock',
);
const descripcion = computed(
  () => catalogo.modulos.find((modulo) => modulo.clave === props.modulo)?.descripcion ?? '',
);
const plan = computed(() =>
  planQueLoIncluye(catalogo.planes, props.modulo, sesion.negocio?.suscripcion?.plan),
);
const titulo = computed(() =>
  plan.value
    ? `${nombre.value} viene en el plan ${plan.value.nombre}`
    : `${nombre.value} no viene en tu plan`,
);
// Solo junto al plan que lo trae: "Viene en el plan Pro. Tu plan actual es Restaurante".
const planActual = computed(() => (plan.value ? sesion.negocio?.suscripcion?.nombrePlan : null));

/** Lo que puede hacer quien lo ve. */
const accion = computed(() => {
  if (sesion.rol === 'administrador_zenda') {
    return {
      label: 'Activarlo en el plan',
      icon: 'i-lucide-toggle-right',
      to: '/admin/configuracion',
    };
  }
  if (puede(sesion.rol, 'verSuscripcion') && sesion.negocio) {
    return {
      label: 'Agregarlo por WhatsApp',
      icon: 'i-lucide-message-circle',
      to: enlaceWhatsAppZenda(sesion.negocio, 'agregar_modulo', props.modulo),
      target: '_blank',
    };
  }
  return null;
});
const inicio = computed(() => (sesion.rol ? inicioDe(sesion.rol, sesion.modulos) : '/'));
</script>

<template>
  <div :class="!enVentana && 'grid min-h-[60vh] place-items-center'">
    <section
      :aria-labelledby="idTitulo"
      class="relative isolate w-full max-w-lg overflow-hidden bg-default p-6 text-center sm:p-8"
      :class="
        !enVentana && 'rounded-2xl shadow-sm ring-1 ring-default motion-safe:animate-aparecer'
      "
    >
      <!-- Brillo suave de la marca detrás del ícono. -->
      <div
        aria-hidden="true"
        class="pointer-events-none absolute -top-24 left-1/2 -z-10 size-64 -translate-x-1/2 rounded-full bg-primary-400/20 blur-3xl dark:bg-primary-400/15"
      />

      <div aria-hidden="true" class="relative mx-auto size-16">
        <div
          class="grid size-16 place-items-center rounded-2xl bg-primary-50 text-primary-600 ring-1 ring-primary-200 dark:bg-primary-400/10 dark:text-primary-300 dark:ring-primary-400/25"
        >
          <UIcon :name="iconoDelModulo" class="size-8" />
        </div>
        <span
          class="absolute -right-2 -bottom-2 grid size-7 place-items-center rounded-full bg-default text-muted shadow-sm ring-1 ring-default"
        >
          <UIcon name="i-lucide-lock" class="size-3.5" />
        </span>
      </div>

      <p class="mt-5 text-xs font-semibold tracking-wider text-primary uppercase">
        No viene en tu plan
      </p>
      <h2 :id="idTitulo" class="mt-1 text-xl font-bold text-balance text-highlighted">
        {{ titulo }}
      </h2>
      <p v-if="descripcion" class="mt-2 text-pretty text-toned">{{ descripcion }}.</p>
      <p class="mt-3 text-sm text-pretty text-muted">
        <template v-if="planActual">Tu plan actual es {{ planActual }}. </template>
        <template v-if="!accion">Pídele al dueño del negocio que lo agregue.</template>
        <template v-else>Al agregarlo, se activa al instante, sin volver a ingresar.</template>
      </p>

      <div class="mt-6 flex flex-col-reverse justify-center gap-2 sm:flex-row">
        <UButton
          v-if="enVentana"
          color="neutral"
          variant="ghost"
          size="lg"
          label="Ahora no"
          class="min-h-11 justify-center"
          @click="emit('cerrar')"
        />
        <UButton
          v-else
          :to="inicio"
          color="neutral"
          variant="ghost"
          size="lg"
          icon="i-lucide-arrow-left"
          label="Ir al inicio"
          class="min-h-11 justify-center"
        />
        <UButton
          v-if="accion"
          v-bind="accion"
          size="lg"
          class="min-h-11 justify-center px-5 font-semibold"
        />
      </div>
    </section>
  </div>
</template>
