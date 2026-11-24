<!--
  Autorizar algo delicado de la caja: quitar un producto ya escaneado o cancelar la venta.
  - Si quien vende es supervisor, administrador o dueño, solo confirma: lo autoriza él mismo.
  - Si es un cajero, quien autoriza se elige y escribe su PIN en esta misma caja.
  En los dos casos queda en la auditoría (POST /autorizaciones). Con 5 PIN equivocados seguidos,
  ese PIN se bloquea unos minutos.
-->
<script setup>
const props = defineProps({
  accion: {
    type: /** @type {import('vue').PropType<'quitar_producto' | 'cancelar_venta'>} */ (String),
    required: true,
  },
  /** Lo que sale de la venta, con su cantidad. */
  productos: {
    type: /** @type {import('vue').PropType<{ productoId: string, cantidad: string }[]>} */ (Array),
    required: true,
  },
  /** Qué se va a hacer, en palabras: "Quitar 1 × Leche entera 1 L". */
  descripcion: { type: String, required: true },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });

const emit = defineEmits({
  /** @param {{ id: string, nombre: string }} _autorizadoPor */
  autorizado: (_autorizadoPor) => true,
});

const sesion = useSesionStore();
const ventaRapida = useVentaRapidaStore();

const autorizaElMismo = computed(() => puede(sesion.rol, 'autorizarEnCaja'));
const quienes = ref(
  /** @type {{ id: string, nombre: string, rol: import('~/utils/roles.js').Rol }[]} */ ([]),
);
/** sin_cargar · cargando · listo · error */
const estadoQuienes = ref('sin_cargar');
const supervisorId = ref('');
const pin = ref('');
const enviando = ref(false);
const error = ref('');

const titulo = computed(() =>
  props.accion === 'cancelar_venta' ? 'Cancelar la venta' : 'Quitar de la venta',
);
const textoDelBoton = computed(() =>
  props.accion === 'cancelar_venta' ? 'Cancelar la venta' : 'Quitar',
);

watch(abierto, (estaAbierto) => {
  if (!estaAbierto) return;
  pin.value = '';
  error.value = '';
  if (!autorizaElMismo.value) cargarQuienes();
});

async function cargarQuienes() {
  estadoQuienes.value = 'cargando';
  try {
    quienes.value = await useApi().get('/autorizaciones/quienes-autorizan');
    // Si hay uno solo (el supervisor del turno), ya queda elegido.
    if (!quienes.value.some((persona) => persona.id === supervisorId.value)) {
      supervisorId.value = quienes.value.length === 1 ? (quienes.value[0]?.id ?? '') : '';
    }
    estadoQuienes.value = 'listo';
  } catch {
    estadoQuienes.value = 'error';
  }
}

const puedeEnviar = computed(
  () => autorizaElMismo.value || (Boolean(supervisorId.value) && pin.value.length >= 4),
);

async function autorizar() {
  if (!puedeEnviar.value || enviando.value) return;
  enviando.value = true;
  error.value = '';
  try {
    const { autorizadoPor } = await ventaRapida.autorizar(
      props.accion,
      props.productos,
      autorizaElMismo.value ? undefined : { supervisorId: supervisorId.value, pin: pin.value },
    );
    abierto.value = false;
    emit('autorizado', autorizadoPor);
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    pin.value = '';
  } finally {
    enviando.value = false;
  }
}
</script>

<template>
  <UModal v-model:open="abierto" :title="titulo" :dismissible="!enviando">
    <template #body>
      <div class="space-y-5">
        <p class="rounded-xl bg-elevated/60 p-4 font-medium text-highlighted ring-1 ring-default">
          {{ descripcion }}
        </p>

        <p v-if="autorizaElMismo" class="text-sm text-muted">Queda en la auditoría a tu nombre.</p>

        <template v-else>
          <div v-if="estadoQuienes === 'cargando'" class="space-y-2">
            <USkeleton class="h-12 rounded-xl" />
            <USkeleton class="h-40 rounded-xl" />
          </div>
          <UAlert
            v-else-if="estadoQuienes === 'error'"
            color="warning"
            variant="subtle"
            icon="i-lucide-wifi-off"
            title="No pudimos traer quién autoriza"
            :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cargarQuienes }]"
          />
          <UEmpty
            v-else-if="!quienes.length"
            icon="i-lucide-key-round"
            title="Nadie puede autorizar todavía"
            description="El supervisor, el administrador o el dueño debe crear su PIN en Perfil."
          />
          <template v-else>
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
            <TecladoPin v-model="pin" :deshabilitado="enviando" @listo="autorizar" />
          </template>
        </template>

        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="error"
          role="alert"
        />
      </div>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          size="xl"
          label="Volver"
          :disabled="enviando"
          @click="abierto = false"
        />
        <UButton
          color="error"
          size="xl"
          icon="i-lucide-shield-check"
          :label="autorizaElMismo ? textoDelBoton : `Autorizar · ${textoDelBoton.toLowerCase()}`"
          :loading="enviando"
          :disabled="!puedeEnviar"
          @click="autorizar"
        />
      </div>
    </template>
  </UModal>
</template>
