<!--
  Bienvenida de la caja cerrada: se escribe el efectivo inicial (la base para dar cambio)
  con montos rápidos, y se abre el turno. Sin caja abierta no se pueden tomar pedidos.
  En SuperZenda dice qué caja es este equipo y deja cambiarla. Si la persona ya tiene otra
  caja abierta (solo puede tener una), la lleva a esa.
-->
<script setup>
const caja = useCajaStore();
const cajas = useCajasStore();
const sesion = useSesionStore();
const toast = useToast();

const MONTOS_RAPIDOS = Object.freeze(['50000', '100000', '200000']);
const montoInicial = ref('');
const abriendo = ref(false);
const valido = computed(() => montoInicial.value !== '' && esMontoValido(montoInicial.value));

async function abrir() {
  abriendo.value = true;
  try {
    await caja.abrir(montoInicial.value);
    toast.add({
      title: 'Caja abierta',
      description: `Base de ${formatearPesos(montoInicial.value)}. ¡Buen turno!`,
      icon: 'i-lucide-circle-check',
      color: 'success',
    });
  } catch (error) {
    toast.add({
      title: error instanceof ErrorApi ? error.message : MENSAJE_ERROR_GENERICO,
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
    if (error instanceof ErrorApi && error.codigo === 'TURNO_YA_ABIERTO') caja.cargarTurno();
    if (error instanceof ErrorApi && error.codigo === 'YA_TIENES_UNA_CAJA_ABIERTA') irALaSuya();
  } finally {
    abriendo.value = false;
  }
}

/** La persona ya tiene otra caja abierta: este equipo pasa a ser esa. */
async function irALaSuya() {
  await cajas.cargar();
  const laSuya = cajas.lista.find((una) => una.turno?.abiertoPor.id === sesion.usuario?.id);
  if (laSuya) caja.elegirCaja(laSuya);
}
</script>

<template>
  <div class="grid min-h-[60vh] place-items-center">
    <form class="w-full max-w-md space-y-6 text-center" @submit.prevent="valido && abrir()">
      <div class="mx-auto grid size-16 place-items-center rounded-2xl bg-primary/10">
        <UIcon name="i-lucide-calculator" class="size-9 text-primary" />
      </div>
      <div class="space-y-1">
        <h2 class="text-2xl font-bold text-highlighted">
          Abre {{ caja.cajaDelEquipo?.nombre ?? 'la caja' }} para empezar a vender
        </h2>
        <p class="text-muted">Escribe el efectivo con el que empiezas, para dar cambio.</p>
      </div>

      <div class="space-y-3 text-left">
        <CampoDinero v-model="montoInicial" etiqueta="Efectivo inicial" autofocus />
        <div class="grid grid-cols-3 gap-2">
          <UButton
            v-for="monto in MONTOS_RAPIDOS"
            :key="monto"
            :label="formatearPesos(monto)"
            color="neutral"
            :variant="montoInicial === monto ? 'solid' : 'outline'"
            size="lg"
            block
            @click="montoInicial = monto"
          />
        </div>
      </div>

      <UButton
        type="submit"
        block
        size="xl"
        icon="i-lucide-lock-open"
        label="Abrir caja"
        :loading="abriendo"
        :disabled="!valido"
      />
      <UButton
        v-if="caja.cajaDelEquipo"
        color="neutral"
        variant="ghost"
        icon="i-lucide-arrow-left-right"
        :label="`Este equipo no es ${caja.cajaDelEquipo.nombre}`"
        :disabled="abriendo"
        @click="caja.cambiarDeCaja"
      />
    </form>
  </div>
</template>
