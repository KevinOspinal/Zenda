<!--
  Cerrar la caja con arqueo: se cuenta el efectivo (por billetes y monedas, o escribiendo
  el total), se compara en vivo con lo que debería haber y se cierra el turno. Si quedan
  pedidos sin cobrar, no se puede cerrar (regla del backend). Al terminar muestra el
  resultado: cuadra, sobra o falta.
  En SuperZenda se cierra la caja de este equipo y dice cuál. No hay propinas.
  Si salió efectivo del cajón (retiros, egresos o gastos, devoluciones), dice de dónde sale lo
  que debería haber: base + efectivo cobrado − lo que salió.
-->
<script setup>
const props = defineProps({
  /** Turno abierto con su resumen (GET /caja/actual). */
  turno: { type: /** @type {import('vue').PropType<any>} */ (Object), default: null },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });
const emit = defineEmits({ cerrada: () => true });

const caja = useCajaStore();
const sesion = useSesionStore();
const pantallaGrande = useMediaQuery('(min-width: 1024px)');
const deSupermercado = computed(() => sesion.tipoNegocio === 'supermercado');
/** "Cerrar la caja" o, en SuperZenda, "Cerrar Caja 2". */
const nombreDeLaCaja = computed(() => caja.cajaDelEquipo?.nombre ?? 'la caja');

const modo = ref(/** @type {'contar' | 'escribir'} */ ('contar'));
const conteo = ref(/** @type {Record<number, number>} */ ({}));
const totalEscrito = ref('');
const cerrando = ref(false);
const error = ref('');
const cierre = ref(/** @type {any} */ (null));

watch(
  abierto,
  (estaAbierto) => {
    if (!estaAbierto) return;
    conteo.value = {};
    totalEscrito.value = '';
    error.value = '';
    cierre.value = null;
  },
  { immediate: true },
);

const resumen = computed(() => props.turno?.resumen ?? null);
const pendientes = computed(() => resumen.value?.pedidos.abiertos ?? 0);

/** Efectivo contado: por denominaciones o el total escrito. Null si aún no hay un valor. */
const contado = computed(() => {
  if (modo.value === 'escribir') {
    return totalEscrito.value && esMontoValido(totalEscrito.value)
      ? aDecimal(totalEscrito.value)
      : null;
  }
  return totalDelConteo(conteo.value);
});
const arqueo = computed(() =>
  contado.value && resumen.value
    ? aparienciaDeArqueo(contado.value.minus(resumen.value.efectivoEsperado))
    : null,
);

async function cerrar() {
  if (!contado.value) return;
  cerrando.value = true;
  error.value = '';
  try {
    cierre.value = await caja.cerrar(montoComoTexto(contado.value));
    emit('cerrada');
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  } finally {
    cerrando.value = false;
  }
}

/** Retiros y gastos del turno que se cerró (para el resultado). */
const sacadoEnElCierre = computed(() =>
  cierre.value
    ? sumar([cierre.value.resumen.retiros ?? 0, cierre.value.resumen.egresos ?? 0])
    : aDecimal(0),
);

const resultado = computed(() =>
  cierre.value ? aparienciaDeArqueo(cierre.value.arqueo.diferencia) : null,
);

/** Retiros, egresos o gastos y devoluciones en efectivo del turno: lo que salió del cajón. */
const salio = computed(() =>
  resumen.value
    ? sumar([
        resumen.value.retiros ?? 0,
        resumen.value.egresos ?? 0,
        resumen.value.devoluciones?.efectivo ?? 0,
      ])
    : aDecimal(0),
);
const egresos = computed(() => nombreDelEgreso(sesion.tipoNegocio).varios);

/**
 * De dónde sale lo que debería haber en el cajón. En un supermercado siempre; en un
 * restaurante, solo si salió efectivo (si no, es la base más lo cobrado).
 */
const deDondeSale = computed(() => {
  if (!props.turno || !resumen.value) return '';
  if (!deSupermercado.value && !salio.value.greaterThan(0)) return '';
  const partes = [
    `Base ${formatearPesos(props.turno.montoInicial)}`,
    `+ ${formatearPesos(resumen.value.ventasPorMetodo.efectivo)} en efectivo`,
  ];
  if (aDecimal(resumen.value.retiros ?? 0).greaterThan(0)) {
    partes.push(`− ${formatearPesos(resumen.value.retiros ?? 0)} de retiros`);
  }
  if (aDecimal(resumen.value.egresos ?? 0).greaterThan(0)) {
    partes.push(`− ${formatearPesos(resumen.value.egresos ?? 0)} de ${egresos.value}`);
  }
  const devuelto = resumen.value.devoluciones?.efectivo ?? '0';
  if (aDecimal(devuelto).greaterThan(0)) {
    partes.push(`− ${formatearPesos(devuelto)} de devoluciones`);
  }
  return partes.join(' ');
});
</script>

<template>
  <UModal
    v-model:open="abierto"
    :title="
      deSupermercado
        ? cierre
          ? `${nombreDeLaCaja} cerrada`
          : `Cerrar ${nombreDeLaCaja}`
        : cierre
          ? 'Caja cerrada'
          : 'Cerrar la caja'
    "
    :fullscreen="!pantallaGrande"
    :dismissible="!cerrando"
    :ui="{ content: 'lg:max-w-3xl' }"
  >
    <template #body>
      <!-- Resultado del arqueo. -->
      <div v-if="cierre && resultado" class="space-y-5 py-2 text-center">
        <div
          class="mx-auto grid size-20 place-items-center rounded-full"
          :class="
            resultado.tipo === 'cuadra'
              ? 'bg-success/15'
              : resultado.tipo === 'sobrante'
                ? 'bg-info/15'
                : 'bg-error/15'
          "
        >
          <UIcon
            :name="resultado.tipo === 'cuadra' ? 'i-lucide-party-popper' : 'i-lucide-scale'"
            class="size-11 motion-safe:animate-bounce"
            :class="
              resultado.tipo === 'cuadra'
                ? 'text-success'
                : resultado.tipo === 'sobrante'
                  ? 'text-info'
                  : 'text-error'
            "
          />
        </div>
        <ChipEstado :apariencia="resultado" tamano="lg" variante="soft" class="text-xl" />
        <div class="mx-auto grid max-w-md grid-cols-2 gap-3 text-left">
          <div class="rounded-xl bg-elevated/60 p-3">
            <p class="text-sm text-muted">Esperado</p>
            <p class="cifra font-bold">{{ formatearPesos(cierre.arqueo.efectivoEsperado) }}</p>
          </div>
          <div class="rounded-xl bg-elevated/60 p-3">
            <p class="text-sm text-muted">Contado</p>
            <p class="cifra font-bold">{{ formatearPesos(cierre.arqueo.montoContado) }}</p>
          </div>
          <div class="rounded-xl bg-elevated/60 p-3">
            <p class="text-sm text-muted">Vendido</p>
            <p class="cifra font-bold">{{ formatearPesos(cierre.resumen.totalVendido) }}</p>
          </div>
          <div v-if="deSupermercado" class="rounded-xl bg-elevated/60 p-3">
            <p class="text-sm text-muted">
              {{ cierre.resumen.devoluciones?.cantidad ? 'Salió del cajón' : 'Retiros y egresos' }}
            </p>
            <p class="cifra font-bold">
              {{
                formatearPesos(
                  sumar([
                    cierre.resumen.retiros ?? 0,
                    cierre.resumen.egresos ?? 0,
                    cierre.resumen.devoluciones?.efectivo ?? 0,
                  ]),
                )
              }}
            </p>
          </div>
          <div v-else class="rounded-xl bg-elevated/60 p-3">
            <p class="text-sm text-muted">Propinas</p>
            <p class="cifra font-bold">{{ formatearPesos(cierre.resumen.propinas) }}</p>
          </div>
          <!-- Restaurante: los retiros y gastos del turno, solo si hubo. -->
          <div
            v-if="!deSupermercado && sacadoEnElCierre.greaterThan(0)"
            class="col-span-2 rounded-xl bg-elevated/60 p-3"
          >
            <p class="text-sm text-muted">Retiros y gastos</p>
            <p class="cifra font-bold">{{ formatearPesos(sacadoEnElCierre) }}</p>
          </div>
        </div>
      </div>

      <!-- No se puede cerrar con pedidos sin cobrar. -->
      <UAlert
        v-else-if="pendientes > 0"
        color="warning"
        variant="subtle"
        icon="i-lucide-receipt"
        :title="`Hay ${pendientes} ${pendientes === 1 ? 'pedido' : 'pedidos'} sin cobrar`"
        description="Cóbralos o anúlalos antes de cerrar la caja."
      />

      <!-- Contar el efectivo. -->
      <div v-else-if="resumen" class="space-y-5">
        <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Forma de contar">
          <UButton
            v-for="opcion in [
              {
                valor: 'contar',
                etiqueta: 'Contar billetes y monedas',
                icono: 'i-lucide-banknote',
              },
              { valor: 'escribir', etiqueta: 'Escribir el total', icono: 'i-lucide-pencil' },
            ]"
            :key="opcion.valor"
            :label="opcion.etiqueta"
            :icon="opcion.icono"
            size="lg"
            block
            role="radio"
            :aria-checked="modo === opcion.valor"
            :color="modo === opcion.valor ? 'primary' : 'neutral'"
            :variant="modo === opcion.valor ? 'soft' : 'outline'"
            @click="modo = /** @type {any} */ (opcion.valor)"
          />
        </div>

        <ConteoEfectivo v-if="modo === 'contar'" v-model="conteo" />
        <CampoDinero v-else v-model="totalEscrito" etiqueta="Efectivo contado" autofocus />

        <!-- Comparación en vivo. -->
        <div
          class="grid gap-3 rounded-2xl bg-elevated/60 p-4 ring-1 ring-default sm:grid-cols-3"
          aria-live="polite"
        >
          <div>
            <p class="text-sm text-muted">Debería haber</p>
            <p class="cifra text-xl font-bold text-highlighted">
              {{ formatearPesos(resumen.efectivoEsperado) }}
            </p>
          </div>
          <div>
            <p class="text-sm text-muted">Contado</p>
            <p class="cifra text-xl font-bold text-highlighted">
              {{ contado ? formatearPesos(contado) : '—' }}
            </p>
          </div>
          <div class="flex items-center sm:justify-end">
            <ChipEstado v-if="arqueo" :apariencia="arqueo" tamano="lg" variante="soft" />
          </div>
          <p v-if="deDondeSale" class="cifra text-sm text-muted sm:col-span-3">
            {{ deDondeSale }}
          </p>
        </div>

        <ul class="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <li
            v-for="(monto, metodo) in ventasPorMetodoVisibles(resumen.ventasPorMetodo)"
            :key="metodo"
            class="rounded-lg bg-default p-2 ring-1 ring-default"
          >
            <span class="flex items-center gap-1 text-muted">
              <UIcon :name="METODOS_PAGO[metodo].icono" class="size-4" />
              {{ METODOS_PAGO[metodo].etiqueta }}
            </span>
            <span class="cifra font-semibold text-highlighted">{{ formatearPesos(monto) }}</span>
          </li>
        </ul>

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
        <UButton v-if="cierre" size="xl" block label="Listo" @click="abierto = false" />
        <template v-else>
          <UButton
            color="neutral"
            variant="ghost"
            size="lg"
            label="Volver"
            :disabled="cerrando"
            @click="abierto = false"
          />
          <UButton
            v-if="pendientes === 0"
            size="lg"
            icon="i-lucide-lock"
            :label="deSupermercado ? `Cerrar ${nombreDeLaCaja}` : 'Cerrar caja'"
            :loading="cerrando"
            :disabled="!contado"
            @click="cerrar"
          />
        </template>
      </div>
    </template>
  </UModal>
</template>
