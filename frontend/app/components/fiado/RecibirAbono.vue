<!--
  Recibir un abono de fiado en la caja de este equipo (SuperZenda). Se busca al cliente, se ve
  cuánto debe y se escribe cuánto abona (o «Todo»), con qué método y una nota opcional.
  Lo puede hacer el cajero: no mueve la venta, solo baja lo que el cliente debe. Si es en
  efectivo, entra al cajón (sube el efectivo esperado del turno). No se puede abonar más de lo
  que debe. Queda en la auditoría y en el estado de cuenta del cliente.
-->
<script setup>
const abierto = defineModel('abierto', { type: Boolean, default: false });

const caja = useCajaStore();
const toast = useToast();

const cliente = ref(/** @type {any} */ (null));
const { cuenta, cargando, error: errorCuenta } = useCuentaDeFiado(cliente);

const monto = ref('');
const metodo = ref('efectivo');
const nota = ref('');
const enviando = ref(false);
const error = ref('');

const METODOS = METODOS_DE_ABONO.map((valor) => ({
  valor,
  ...METODOS_PAGO[/** @type {keyof typeof METODOS_PAGO} */ (valor)],
}));

watch(abierto, (estaAbierto) => {
  if (!estaAbierto) return;
  cliente.value = null;
  monto.value = '';
  metodo.value = 'efectivo';
  nota.value = '';
  error.value = '';
});

const problema = computed(() =>
  cuenta.value ? problemaDelAbono(monto.value, cuenta.value.saldoFiado) : null,
);
const puedeEnviar = computed(() => Boolean(cuenta.value) && !problema.value && !enviando.value);

async function registrar() {
  if (!puedeEnviar.value || !cuenta.value) return;
  enviando.value = true;
  error.value = '';
  try {
    const { cliente: actualizado } = await useApi().post(`/fiado/${cuenta.value.id}/abonos`, {
      cajaId: caja.cajaId,
      monto: monto.value,
      metodo: metodo.value,
      ...(nota.value.trim() ? { nota: nota.value.trim() } : {}),
    });
    abierto.value = false;
    toast.add({
      title: `Abono de ${formatearPesos(monto.value)} recibido`,
      description: aDecimal(actualizado.saldoFiado).isZero()
        ? `${actualizado.nombre} quedó al día.`
        : `${actualizado.nombre} ahora debe ${formatearPesos(actualizado.saldoFiado)}.`,
      icon: 'i-lucide-circle-check',
      color: 'success',
    });
    // El efectivo esperado del turno cambió.
    caja.cargarTurno();
  } catch (fallo) {
    error.value =
      fallo instanceof ErrorApi && fallo.codigo === 'CAJA_CERRADA'
        ? 'La caja está cerrada: ábrela para recibir el abono.'
        : fallo instanceof ErrorApi
          ? fallo.message
          : MENSAJE_ERROR_GENERICO;
  } finally {
    enviando.value = false;
  }
}
</script>

<template>
  <UModal v-model:open="abierto" title="Recibir abono de fiado" :dismissible="!enviando">
    <template #body>
      <form class="space-y-5" @submit.prevent="registrar">
        <SelectorCliente
          v-model="cliente"
          etiqueta="Buscar al cliente"
          :abrir="abierto"
          :con-registro="false"
        />

        <p v-if="cargando" class="text-sm text-muted">Revisando su cuenta…</p>
        <UAlert
          v-else-if="errorCuenta"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="errorCuenta"
        />
        <template v-else-if="cuenta">
          <div class="flex items-baseline justify-between gap-3 rounded-xl bg-elevated/60 p-4">
            <span class="text-muted">Debe</span>
            <span class="cifra text-2xl font-bold text-highlighted">
              {{ formatearPesos(cuenta.saldoFiado) }}
            </span>
          </div>

          <template v-if="aDecimal(cuenta.saldoFiado).greaterThan(0)">
            <div class="space-y-2">
              <CampoDinero v-model="monto" etiqueta="Cuánto abona" autofocus />
              <UButton
                color="neutral"
                variant="outline"
                icon="i-lucide-check-check"
                :label="`Todo: ${formatearPesos(cuenta.saldoFiado)}`"
                @click="monto = montoComoTexto(cuenta.saldoFiado)"
              />
              <p v-if="monto && problema" class="text-sm text-error" role="alert">
                {{ problema }}
              </p>
            </div>

            <div class="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Cómo abona">
              <button
                v-for="opcion in METODOS"
                :key="opcion.valor"
                type="button"
                role="radio"
                :aria-checked="metodo === opcion.valor"
                class="flex flex-col items-center gap-1 rounded-xl px-1 py-3 text-xs font-semibold ring-1 transition active:scale-[0.98] sm:text-sm motion-reduce:transition-none"
                :class="
                  metodo === opcion.valor
                    ? 'bg-primary/10 text-primary ring-2 ring-primary'
                    : 'bg-default text-toned ring-default hover:ring-accented'
                "
                @click="metodo = opcion.valor"
              >
                <UIcon :name="opcion.icono" class="size-6" />
                {{ opcion.etiqueta }}
              </button>
            </div>

            <UFormField label="Nota" hint="Opcional">
              <UInput
                v-model="nota"
                size="lg"
                class="w-full"
                maxlength="300"
                placeholder="Ej.: Abono de la quincena"
              />
            </UFormField>
          </template>
          <p v-else class="text-sm text-muted">{{ cuenta.nombre }} está al día: no debe nada.</p>
        </template>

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
          icon="i-lucide-hand-coins"
          label="Recibir abono"
          :loading="enviando"
          :disabled="!puedeEnviar"
          @click="registrar"
        />
      </div>
    </template>
  </UModal>
</template>
