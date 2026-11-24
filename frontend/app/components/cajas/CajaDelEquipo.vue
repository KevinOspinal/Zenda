<!--
  La caja de este equipo (SuperZenda), antes de vender o de ver el turno. Resuelve, en orden:
  1. Qué caja es el equipo: si no se sabe, se elige sola cuando se puede (la que la persona
     tiene abierta, o la única activa) o se pregunta (ElegirCaja).
  2. El turno de esa caja: cargando, error, abierta por otra persona (un cajero no la puede
     usar) o cerrada (AbrirCaja).
  3. Con el turno abierto, muestra lo de adentro (el slot por defecto).
  El slot `cargando` cambia el esqueleto mientras carga. Con `preguntar-caja` en false no se
  pregunta (el supervisor elige desde "Cómo van las cajas"), pero sí se elige sola.
  La usan la caja rápida (/mostrador) y el turno de la caja (/caja).
-->
<script setup>
defineProps({
  /** Pregunta qué caja es el equipo si no se puede elegir sola. */
  preguntarCaja: { type: Boolean, default: true },
});

const caja = useCajaStore();
const cajas = useCajasStore();
const sesion = useSesionStore();

onMounted(async () => {
  caja.cargarTurno();
  await cajas.cargar();
  // Solo al entrar: si después se cambia de caja a mano, se respeta la elección.
  elegirSolaSiSePuede();
});

function elegirSolaSiSePuede() {
  if (!caja.faltaElegirCaja) return;
  const sugerida = cajaSugeridaParaElEquipo(cajas.lista, sesion.usuario?.id);
  if (sugerida) caja.elegirCaja(sugerida);
}

// Al elegir otra caja, se trae su turno.
watch(
  () => caja.cajaId,
  (cajaId) => cajaId && caja.cargarTurno(),
);

const cargandoCajas = computed(() => cajas.estado === 'cargando' || cajas.estado === 'sin_cargar');
const cargandoTurno = computed(
  () => caja.estadoTurno === 'cargando' || caja.estadoTurno === 'sin_cargar',
);
</script>

<template>
  <!-- 1. Qué caja es este equipo. -->
  <template v-if="caja.faltaElegirCaja">
    <template v-if="!preguntarCaja" />
    <slot v-else-if="cargandoCajas" name="cargando">
      <div class="mx-auto grid max-w-3xl gap-3 py-8 sm:grid-cols-2">
        <USkeleton v-for="n in 4" :key="n" class="h-20 rounded-2xl" />
      </div>
    </slot>
    <UEmpty
      v-else-if="cajas.estado === 'error'"
      icon="i-lucide-wifi-off"
      title="No pudimos traer las cajas"
      description="Revisa la conexión e inténtalo de nuevo."
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cajas.cargar }]"
    />
    <ElegirCaja v-else />
  </template>

  <!-- 2. El turno de la caja. -->
  <slot v-else-if="cargandoTurno" name="cargando">
    <div class="space-y-4">
      <USkeleton class="h-14 rounded-xl" />
      <USkeleton class="h-80 rounded-xl" />
    </div>
  </slot>
  <UEmpty
    v-else-if="caja.estadoTurno === 'error'"
    icon="i-lucide-wifi-off"
    title="No pudimos cargar la caja"
    :description="caja.errorTurno"
    :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: caja.cargarTurno }]"
  />
  <div v-else-if="caja.deOtraPersona" class="grid min-h-[50vh] place-items-center">
    <UEmpty
      icon="i-lucide-user-lock"
      :title="`${caja.cajaDelEquipo?.nombre} está ocupada`"
      :description="`${caja.deOtraPersona}.`"
      :actions="[
        { label: 'Usar otra caja', icon: 'i-lucide-arrow-left-right', onClick: caja.cambiarDeCaja },
        {
          label: 'Revisar de nuevo',
          icon: 'i-lucide-rotate-cw',
          color: 'neutral',
          variant: 'ghost',
          onClick: caja.cargarTurno,
        },
      ]"
    />
  </div>
  <AbrirCaja v-else-if="!caja.turno" />

  <!-- 3. Con el turno abierto. -->
  <slot v-else />
</template>
