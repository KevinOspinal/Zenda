<!--
  Un retiro, un egreso o abrir el cajón sin vender, en la caja de este equipo (SuperZenda).
  - Retiro: cuánto efectivo se saca para guardarlo (con un atajo para dejar solo la base).
  - Egreso: cuánto se pagó y en qué.
  - Abrir el cajón: no mueve dinero; la nota es opcional.
  Si quien está en la caja es un cajero, lo autoriza un supervisor con su PIN (QuienAutoriza).
  Al registrarlo se imprime el comprobante: la impresora abre el cajón.
-->
<script setup>
const props = defineProps({
  tipo: {
    type: /** @type {import('vue').PropType<import('~/utils/movimientosDeCaja.js').TipoMovimientoCaja>} */ (
      String
    ),
    required: true,
  },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });

const emit = defineEmits({
  /** @param {import('~/stores/caja.js').MovimientoDeCaja} _movimiento */
  registrado: (_movimiento) => true,
});

const caja = useCajaStore();
const sesion = useSesionStore();
const toast = useToast();
const { imprimir } = useImpresion();

const datos = computed(() => TIPOS_MOVIMIENTO_CAJA[props.tipo]);
const autorizaElMismo = computed(() => puede(sesion.rol, 'autorizarEnCaja'));
const efectivoEsperado = computed(() => caja.turno?.resumen?.efectivoEsperado ?? null);
/** Retirar todo menos la base: lo que queda en el cajón para dar cambio. */
const todoMenosLaBase = computed(() => {
  if (!efectivoEsperado.value || !caja.turno) return null;
  const sobra = aDecimal(efectivoEsperado.value).minus(caja.turno.montoInicial);
  return sobra.greaterThan(0) ? sobra : null;
});

const monto = ref('');
const motivo = ref('');
const supervisorId = ref('');
const pin = ref('');
const enviando = ref(false);
const error = ref('');

watch(abierto, (estaAbierto) => {
  if (!estaAbierto) return;
  monto.value = '';
  motivo.value = '';
  pin.value = '';
  error.value = '';
});

const problemaDelMonto = computed(() =>
  datos.value.conMonto ? problemaDelMontoDeCaja(monto.value, efectivoEsperado.value) : null,
);
const faltaMotivo = computed(() => datos.value.motivoObligatorio && !motivo.value.trim());
const autorizado = computed(
  () => autorizaElMismo.value || (Boolean(supervisorId.value) && pin.value.length >= 4),
);
const puedeEnviar = computed(
  () => !problemaDelMonto.value && !faltaMotivo.value && autorizado.value,
);

const textoDelBoton = computed(
  () =>
    ({
      retiro: 'Registrar el retiro',
      egreso: 'Registrar el egreso',
      apertura_cajon: 'Abrir el cajón',
    })[props.tipo],
);

async function registrar() {
  if (!puedeEnviar.value || enviando.value) return;
  enviando.value = true;
  error.value = '';
  try {
    const movimiento = await caja.registrarMovimiento({
      tipo: props.tipo,
      ...(datos.value.conMonto ? { monto: monto.value } : {}),
      ...(motivo.value.trim() ? { motivo: motivo.value.trim() } : {}),
      ...(autorizaElMismo.value ? {} : { supervisorId: supervisorId.value, pin: pin.value }),
    });
    abierto.value = false;
    emit('registrado', movimiento);
    avisar(movimiento);
    // El comprobante abre el cajón al imprimirse. Si no hay impresora, no pasa nada más.
    imprimir({
      tipo: 'movimiento',
      movimiento,
      caja: caja.cajaDelEquipo?.nombre ?? '',
      negocio: { nombre: sesion.negocio?.nombre ?? '', nit: sesion.negocio?.nit ?? '' },
    }).catch(() => {});
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    pin.value = '';
  } finally {
    enviando.value = false;
  }
}

/** @param {import('~/stores/caja.js').MovimientoDeCaja} movimiento */
function avisar(movimiento) {
  const valor = movimiento.monto ? ` de ${formatearPesos(movimiento.monto)}` : '';
  toast.add({
    title: `${datos.value.etiqueta}${valor} registrado`,
    description: autorizaElMismo.value
      ? 'Queda en la auditoría a tu nombre.'
      : `Autorizó ${movimiento.autorizadoPor.nombre}.`,
    icon: 'i-lucide-circle-check',
    color: 'success',
  });
}
</script>

<template>
  <UModal v-model:open="abierto" :title="datos.titulo" :dismissible="!enviando">
    <template #body>
      <form class="space-y-5" @submit.prevent="registrar">
        <p class="flex items-center gap-3 text-sm text-muted">
          <span class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10">
            <UIcon :name="datos.icono" class="size-5 text-primary" />
          </span>
          <span>
            <strong v-if="caja.cajaDelEquipo" class="text-highlighted">
              {{ caja.cajaDelEquipo.nombre }} ·
            </strong>
            {{ datos.descripcion }}.
          </span>
        </p>

        <div v-if="datos.conMonto" class="space-y-2">
          <CampoDinero v-model="monto" etiqueta="Cuánto" autofocus />
          <p v-if="efectivoEsperado" class="cifra text-sm text-muted">
            En el cajón debe haber {{ formatearPesos(efectivoEsperado) }}.
          </p>
          <UButton
            v-if="tipo === 'retiro' && todoMenosLaBase"
            color="neutral"
            variant="outline"
            icon="i-lucide-wand-sparkles"
            :label="`Sacar ${formatearPesos(todoMenosLaBase)} y dejar la base`"
            @click="monto = montoComoTexto(todoMenosLaBase)"
          />
          <p v-if="monto && problemaDelMonto" class="text-sm text-error" role="alert">
            {{ problemaDelMonto }}
          </p>
        </div>

        <UFormField
          :label="tipo === 'egreso' ? 'En qué se gastó' : 'Nota (opcional)'"
          :required="datos.motivoObligatorio"
        >
          <UInput
            v-model="motivo"
            :maxlength="MAXIMO_MOTIVO"
            size="xl"
            class="w-full"
            :placeholder="
              tipo === 'egreso'
                ? 'Pago del hielo'
                : tipo === 'retiro'
                  ? 'A la caja fuerte'
                  : 'Cambio de billetes'
            "
            :autofocus="!datos.conMonto"
          />
        </UFormField>

        <p v-if="autorizaElMismo" class="text-sm text-muted">Queda en la auditoría a tu nombre.</p>
        <QuienAutoriza
          v-else
          v-model:supervisor-id="supervisorId"
          v-model:pin="pin"
          :deshabilitado="enviando"
          @listo="registrar"
        />

        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="error"
          role="alert"
        />
      </form>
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
          size="xl"
          :icon="autorizaElMismo ? datos.icono : 'i-lucide-shield-check'"
          :label="autorizaElMismo ? textoDelBoton : `Autorizar · ${textoDelBoton.toLowerCase()}`"
          :loading="enviando"
          :disabled="!puedeEnviar"
          @click="registrar"
        />
      </div>
    </template>
  </UModal>
</template>
