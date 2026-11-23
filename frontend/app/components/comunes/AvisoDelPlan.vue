<!--
  Aviso del plan de Zenda arriba de la app, para el dueño y el administrador de Zenda (los
  textos salen de avisoDeSuscripcion en utils/suscripcion.js):
  - Prueba gratis: tarjeta con el degradado de la marca, los días que quedan en grande y una
    barra que se va vaciando. Se puede ocultar por hoy.
  - Por vencer: en amarillo, con los días que quedan. Se puede ocultar por hoy.
  - Vencida (en los días de gracia): en rojo, no se oculta.
  - Suspendida: solo la ve el administrador de Zenda, porque los demás no pueden entrar.
  El botón abre WhatsApp de Zenda con el mensaje listo; al administrador de Zenda lo lleva a
  Configuración, donde registra el pago. No sale en Configuración, que ya muestra "Tu plan".
  Si la app queda abierta de un día para otro, al cambiar el día se piden de nuevo los días
  que quedan.
-->
<script setup>
const sesion = useSesionStore();
const ruta = useRoute();
const idTitulo = useId();

const ahora = useAhora(60_000);
const hoy = computed(() => diaEnColombia(ahora.value));
// Si falla (por ejemplo, sin conexión), el aviso sigue con los datos de ayer.
watch(hoy, () => sesion.cargarPerfil().catch(() => {}));

const suscripcion = computed(() => sesion.negocio?.suscripcion);
const aviso = computed(() =>
  suscripcion.value && puede(sesion.rol, 'verSuscripcion') && !ruta.meta.sinAvisoDelPlan
    ? avisoDeSuscripcion(suscripcion.value, hoy.value)
    : null,
);

// El aviso que se ocultó, como "estado:día": vuelve al día siguiente o si cambia el estado.
const ocultoHoy = useLocalStorage('zenda:aviso-del-plan-oculto', '');
const claveDeHoy = computed(() => `${suscripcion.value?.estado}:${hoy.value}`);
const visible = computed(
  () => aviso.value && !(aviso.value.cerrable && ocultoHoy.value === claveDeHoy.value),
);

function ocultarPorHoy() {
  ocultoHoy.value = claveDeHoy.value;
}

/** El botón del aviso: WhatsApp de Zenda para el dueño; Configuración para Zenda. */
const accion = computed(() => {
  if (!suscripcion.value || !sesion.negocio) return null;
  if (sesion.rol === 'administrador_zenda') {
    return { label: 'Ver el plan', icon: 'i-lucide-settings', to: '/admin/configuracion' };
  }
  const enPrueba = suscripcion.value.estado === 'prueba';
  return {
    label: enPrueba ? 'Elegir mi plan' : 'Renovar por WhatsApp',
    icon: 'i-lucide-message-circle',
    to: enlaceWhatsAppZenda(sesion.negocio, enPrueba ? 'elegir' : 'renovar'),
    target: '_blank',
  };
});

/**
 * Clases de cada tono. La prueba lleva el degradado de la marca con letra blanca; por vencer
 * y vencida, un fondo suave de su color con la letra normal. Los colores de los textos y del
 * botón cumplen el contraste AA en los dos temas.
 */
const TONOS = Object.freeze({
  primary: {
    caja: 'bg-linear-to-br from-primary-600 via-primary-600 to-secondary-600 text-white shadow-lg shadow-primary-600/25 dark:from-primary-700 dark:via-primary-700 dark:to-secondary-700 dark:shadow-none dark:ring-1 dark:ring-white/10',
    brillo: 'bg-white/20',
    ficha: 'bg-white/15 text-white ring-1 ring-white/30 backdrop-blur-sm',
    unidad: 'text-primary-100',
    etiqueta: 'text-primary-100',
    titulo: 'text-white',
    descripcion: 'text-primary-50/90',
    boton:
      'bg-white text-primary-700 hover:bg-primary-50 active:bg-primary-100 focus-visible:outline-white',
    cerrar: 'text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline-white',
  },
  warning: {
    caja: 'bg-warning-50 ring-1 ring-warning-200 dark:bg-warning-400/10 dark:ring-warning-400/25',
    brillo: 'bg-warning-200/60 dark:bg-warning-400/15',
    ficha:
      'bg-white text-warning-700 shadow-sm ring-1 ring-warning-200 dark:bg-warning-400/15 dark:text-warning-300 dark:shadow-none dark:ring-warning-400/30',
    unidad: 'text-warning-700 dark:text-warning-300',
    etiqueta: 'text-warning-700 dark:text-warning-300',
    titulo: 'text-highlighted',
    descripcion: 'text-toned',
    boton:
      'bg-warning-700 text-white hover:bg-warning-800 active:bg-warning-800 dark:bg-warning-400 dark:text-warning-950 dark:hover:bg-warning-300 dark:active:bg-warning-300',
    cerrar: 'text-muted hover:bg-warning-100 hover:text-highlighted dark:hover:bg-warning-400/15',
  },
  error: {
    caja: 'bg-error-50 ring-1 ring-error-200 dark:bg-error-400/10 dark:ring-error-400/25',
    brillo: 'bg-error-200/60 dark:bg-error-400/15',
    ficha:
      'bg-white text-error-600 shadow-sm ring-1 ring-error-200 dark:bg-error-400/15 dark:text-error-300 dark:shadow-none dark:ring-error-400/30',
    unidad: 'text-error-700 dark:text-error-300',
    etiqueta: 'text-error-700 dark:text-error-300',
    titulo: 'text-highlighted',
    descripcion: 'text-toned',
    boton:
      'bg-error-600 text-white hover:bg-error-700 active:bg-error-700 dark:bg-error-400 dark:text-error-950 dark:hover:bg-error-300 dark:active:bg-error-300',
    cerrar: 'text-muted hover:bg-error-100 hover:text-highlighted dark:hover:bg-error-400/15',
  },
});
const tono = computed(() => TONOS[aviso.value?.color ?? 'primary']);
</script>

<template>
  <section
    v-if="visible && aviso"
    :aria-labelledby="idTitulo"
    class="relative isolate overflow-hidden rounded-2xl motion-safe:animate-aparecer"
    :class="tono.caja"
  >
    <!-- Fondo decorativo: brillos suaves y, en la prueba, una cuadrícula de puntos. -->
    <div aria-hidden="true" class="pointer-events-none absolute inset-0 -z-10">
      <div class="absolute -top-24 -right-16 size-64 rounded-full blur-3xl" :class="tono.brillo" />
      <template v-if="aviso.color === 'primary'">
        <div
          class="absolute -bottom-28 left-1/4 size-64 rounded-full bg-secondary-400/30 blur-3xl"
        />
        <div
          class="absolute inset-0 bg-[radial-gradient(white_1px,transparent_1px)] [mask-image:linear-gradient(to_left,black,transparent_70%)] [background-size:18px_18px] opacity-20"
        />
      </template>
    </div>

    <div
      class="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:gap-6 sm:p-5"
      :class="{ 'sm:pr-16': aviso.cerrable }"
    >
      <div
        class="flex min-w-0 flex-1 items-start gap-4"
        :class="{ 'pr-10 sm:pr-0': aviso.cerrable }"
      >
        <!-- Los días que quedan en grande (el título ya lo dice: es solo visual), o el ícono. -->
        <div
          aria-hidden="true"
          class="flex size-16 shrink-0 flex-col items-center justify-center rounded-xl sm:size-18"
          :class="tono.ficha"
        >
          <template v-if="aviso.contador">
            <span class="text-2xl leading-none font-bold tabular-nums sm:text-3xl">
              {{ aviso.contador.valor }}
            </span>
            <span class="mt-1 text-[11px] leading-none font-medium" :class="tono.unidad">
              {{ aviso.contador.unidad }}
            </span>
          </template>
          <UIcon v-else :name="aviso.icono" class="size-7" />
        </div>

        <div class="min-w-0 flex-1">
          <p
            class="flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase"
            :class="tono.etiqueta"
          >
            <UIcon :name="aviso.icono" class="size-3.5 shrink-0" />
            {{ aviso.etiqueta }}
          </p>
          <h2
            :id="idTitulo"
            class="mt-1 text-base font-bold text-balance sm:text-lg"
            :class="tono.titulo"
          >
            {{ aviso.titulo }}
          </h2>
          <p class="mt-0.5 text-sm text-pretty" :class="tono.descripcion">
            {{ aviso.descripcion }}
          </p>
          <!-- Lo que queda de la prueba: la barra se va vaciando día a día. -->
          <div
            v-if="aviso.restante !== null"
            aria-hidden="true"
            class="mt-3 h-1.5 max-w-sm overflow-hidden rounded-full bg-white/20"
          >
            <div
              class="h-full rounded-full bg-white transition-[width] duration-700"
              :style="{ width: `${Math.max(aviso.restante * 100, 3)}%` }"
            />
          </div>
        </div>
      </div>

      <UButton
        v-if="accion"
        v-bind="accion"
        color="neutral"
        size="lg"
        class="min-h-11 w-full shrink-0 justify-center rounded-xl px-5 font-semibold shadow-sm sm:w-auto"
        :class="tono.boton"
      />
    </div>

    <UButton
      v-if="aviso.cerrable"
      icon="i-lucide-x"
      color="neutral"
      variant="ghost"
      aria-label="Ocultar el aviso por hoy"
      class="absolute top-2 right-2 size-11 justify-center rounded-xl"
      :class="tono.cerrar"
      @click="ocultarPorHoy"
    />
  </section>
</template>
