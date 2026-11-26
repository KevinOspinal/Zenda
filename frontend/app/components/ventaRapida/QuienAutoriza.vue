<!--
  Quién autoriza en la caja de un cajero (SuperZenda): se elige al supervisor, administrador o
  dueño y escribe su PIN en el teclado. Si hay uno solo con PIN, ya queda elegido.
  Lo usan AutorizarEnCaja (quitar productos, cancelar la venta) y MovimientoDeCaja (retiros,
  egresos y abrir el cajón). Al escribir el último dígito avisa con `listo`.
-->
<script setup>
defineProps({
  deshabilitado: { type: Boolean, default: false },
  /** El PIN toma el foco al aparecer (ver TecladoPin). */
  enfocarPin: { type: Boolean, default: true },
});

/** Id de quien autoriza. */
const supervisorId = defineModel('supervisorId', { type: String, default: '' });
/** El PIN que se va escribiendo. */
const pin = defineModel('pin', { type: String, default: '' });

const emit = defineEmits({ listo: () => true });

const quienes = ref(
  /** @type {{ id: string, nombre: string, rol: import('~/utils/roles.js').Rol }[]} */ ([]),
);
/** cargando · listo · error */
const estado = ref('cargando');

async function cargar() {
  estado.value = 'cargando';
  try {
    quienes.value = await useApi().get('/autorizaciones/quienes-autorizan');
    // Si hay uno solo (el supervisor del turno), ya queda elegido.
    if (!quienes.value.some((persona) => persona.id === supervisorId.value)) {
      supervisorId.value = quienes.value.length === 1 ? (quienes.value[0]?.id ?? '') : '';
    }
    estado.value = 'listo';
  } catch {
    estado.value = 'error';
  }
}

onMounted(cargar);
</script>

<template>
  <div v-if="estado === 'cargando'" class="space-y-2">
    <USkeleton class="h-12 rounded-xl" />
    <USkeleton class="h-40 rounded-xl" />
  </div>
  <UAlert
    v-else-if="estado === 'error'"
    color="warning"
    variant="subtle"
    icon="i-lucide-wifi-off"
    title="No pudimos traer quién autoriza"
    :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cargar }]"
  />
  <UEmpty
    v-else-if="!quienes.length"
    icon="i-lucide-key-round"
    title="Nadie puede autorizar todavía"
    description="El supervisor, el administrador o el dueño debe crear su PIN en Perfil."
  />
  <div v-else class="space-y-5">
    <URadioGroup
      v-model="supervisorId"
      legend="Quién autoriza"
      variant="card"
      :items="
        quienes.map((persona) => ({
          value: persona.id,
          label: persona.nombre,
          description: ROLES[persona.rol]?.etiqueta,
        }))
      "
    />
    <TecladoPin
      v-model="pin"
      :deshabilitado="deshabilitado"
      :enfocar="enfocarPin"
      @listo="emit('listo')"
    />
  </div>
</template>
