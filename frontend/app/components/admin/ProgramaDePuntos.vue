<!--
  El programa de puntos por compra (SuperZenda), en Configuración: cada cuántos pesos pagados se
  gana 1 punto y cuánto vale un punto al pagar con él. Con un ejemplo de lo que gana un cliente
  en una compra de $50.000. Apagarlo deja los puntos de los clientes como están, pero no se ganan
  ni se usan.
-->
<script setup>
const props = defineProps({
  /** Negocio de GET /negocios/actual. */
  negocio: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
});

const emit = defineEmits({
  /** @param {any} _negocio */
  guardado: (_negocio) => true,
});

const toast = useToast();
const COMPRA_DE_EJEMPLO = '50000';

/** @param {unknown} valor */
const comoTexto = (valor) => (valor ? montoComoTexto(String(valor)) : '');
const pesosPorPunto = ref(comoTexto(props.negocio.pesosPorPunto) || '1000');
const valorDelPunto = ref(comoTexto(props.negocio.valorDelPunto) || '10');
const encendido = ref(Boolean(props.negocio.pesosPorPunto));

/** Lo que no está bien escrito, o '' si se puede guardar. */
const problema = computed(() => {
  if (!encendido.value) return '';
  for (const valor of [pesosPorPunto.value, valorDelPunto.value]) {
    if (!esMontoValido(valor) || !aDecimal(valor).greaterThan(0)) {
      return 'Escribe valores mayores que cero';
    }
  }
  return '';
});

const ejemplo = computed(() => {
  if (problema.value) return null;
  const ganados = puntosQueGana(COMPRA_DE_EJEMPLO, pesosPorPunto.value);
  return {
    ganados,
    valen: aDecimal(ganados).times(valorDelPunto.value),
    retorno: aDecimal(valorDelPunto.value).dividedBy(pesosPorPunto.value).times(100),
  };
});

async function guardar() {
  try {
    const negocio = await useApi().patch(
      '/negocios/actual',
      encendido.value
        ? { pesosPorPunto: pesosPorPunto.value, valorDelPunto: valorDelPunto.value }
        : { pesosPorPunto: null, valorDelPunto: null },
    );
    toast.add({
      title: encendido.value ? 'Programa de puntos guardado' : 'Programa de puntos apagado',
      icon: 'i-lucide-circle-check',
      color: 'success',
    });
    emit('guardado', negocio);
  } catch (fallo) {
    toast.add({
      title: fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO,
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
  }
}
</script>

<template>
  <section class="space-y-5 rounded-xl bg-default p-5 ring-1 ring-default">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-highlighted">Puntos por compra</h2>
        <p class="text-sm text-muted">
          Al cobrar a nombre de un cliente, gana puntos según lo que paga. Luego paga con ellos en
          la caja.
        </p>
      </div>
      <USwitch v-model="encendido" label="Encendido" />
    </div>

    <div v-if="encendido" class="grid gap-4 sm:grid-cols-2">
      <UFormField label="1 punto por cada" hint="Pesos pagados">
        <CampoDinero v-model="pesosPorPunto" etiqueta="Pesos pagados por cada punto" />
      </UFormField>
      <UFormField label="Cada punto vale" hint="Al pagar con puntos">
        <CampoDinero v-model="valorDelPunto" etiqueta="Valor de un punto" />
      </UFormField>
    </div>

    <p v-if="problema" class="text-sm text-error" role="alert">{{ problema }}</p>
    <div v-else-if="encendido && ejemplo" class="cifra rounded-xl bg-elevated/50 p-4 text-sm">
      Una compra de {{ formatearPesos(COMPRA_DE_EJEMPLO) }} da
      <strong>{{ formatearPuntos(ejemplo.ganados) }}</strong
      >, que valen <strong>{{ formatearPesos(ejemplo.valen) }}</strong> en su próxima compra (le
      devuelves el {{ formatearPorcentaje(ejemplo.retorno.toFixed(2)) }}).
    </div>

    <UButton
      size="lg"
      icon="i-lucide-save"
      label="Guardar"
      loading-auto
      :disabled="Boolean(problema)"
      @click="guardar"
    />
  </section>
</template>
