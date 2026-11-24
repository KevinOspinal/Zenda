<!--
  La caja del supermercado (SuperZenda), en Configuración:
  - Etiquetas de la balanza: cuántos dígitos usa el PLU en el código que imprime la balanza de
    fruver o carnicería (depende de la balanza; casi todas usan 5). Con un ejemplo de cómo se
    lee una etiqueta.
  - Guía para que el recibo salga sin el diálogo de impresión y para abrir el cajón monedero
    desde la impresora. Es una configuración del equipo de la caja, una sola vez.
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

const DIGITOS = Object.freeze([
  { value: 4, label: '4 dígitos', description: 'PLU de 1 a 9.999' },
  { value: 5, label: '5 dígitos', description: 'El más común' },
  { value: 6, label: '6 dígitos', description: 'PLU de hasta 999.999' },
]);

const digitos = ref(props.negocio.balanzaDigitosPlu ?? 5);
const cambio = computed(() => digitos.value !== (props.negocio.balanzaDigitosPlu ?? 5));
/** Cómo se lee una etiqueta con estos dígitos: 1,250 kg del PLU 12. */
const ejemplo = computed(() => ejemploDeEtiqueta(digitos.value));

async function guardar() {
  try {
    const negocio = await useApi().patch('/negocios/actual', { balanzaDigitosPlu: digitos.value });
    toast.add({
      title: 'Etiquetas de la balanza guardadas',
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
    <div>
      <h2 class="text-lg font-semibold text-highlighted">Etiquetas de la balanza</h2>
      <p class="text-sm text-muted">
        La balanza de fruver o carnicería imprime un código que empieza por 2, con el PLU del
        producto y su peso. Al escanearlo, la caja agrega el producto con ese peso. Elige cuántos
        dígitos usa el PLU en tu balanza (lo dice su manual; casi todas usan 5).
      </p>
    </div>

    <URadioGroup v-model="digitos" :items="DIGITOS" orientation="horizontal" variant="card" />

    <div class="space-y-2 rounded-xl bg-elevated/50 p-4 text-sm">
      <p class="font-medium text-highlighted">Así se lee una etiqueta</p>
      <p class="font-mono text-lg tracking-wider" aria-label="Código de ejemplo">
        <span class="text-muted">{{ ejemplo.prefijo }}</span>
        <span class="font-bold text-primary">{{ ejemplo.plu }}</span>
        <span class="font-bold text-success">{{ ejemplo.gramos }}</span>
        <span class="text-muted">{{ ejemplo.control }}</span>
      </p>
      <p class="text-muted">
        <span class="font-semibold text-primary">PLU {{ Number(ejemplo.plu) }}</span> ·
        <span class="font-semibold text-success">1,250 kg</span> · el primero y el último son de
        control.
      </p>
    </div>

    <UButton
      size="lg"
      icon="i-lucide-save"
      label="Guardar"
      loading-auto
      :disabled="!cambio"
      @click="guardar"
    />
  </section>

  <section class="space-y-4 rounded-xl bg-default p-5 ring-1 ring-default">
    <div>
      <h2 class="text-lg font-semibold text-highlighted">Imprimir sin diálogo y abrir el cajón</h2>
      <p class="text-sm text-muted">
        Se configura una vez en cada equipo de caja. Así el recibo sale apenas se cobra, sin que
        nadie toque «Imprimir».
      </p>
    </div>
    <ol class="list-decimal space-y-3 ps-5 text-sm text-toned">
      <li>
        Deja la impresora térmica como <strong>predeterminada</strong> en el computador de la caja.
      </li>
      <li>
        Abre Zenda en Google Chrome con la opción
        <code class="rounded bg-elevated px-1.5 py-0.5">--kiosk-printing</code>: en el acceso
        directo de Chrome, clic derecho → Propiedades → al final de «Destino», después de un
        espacio.
      </li>
      <li>
        En <strong>Perfil</strong> de ese equipo, enciende «Imprimir el recibo al cobrar» y elige el
        ancho del papel.
      </li>
      <li>
        <strong>El cajón monedero</strong> va conectado a la impresora (cable RJ11). En las
        preferencias del controlador de la impresora, activa «Abrir cajón» al imprimir: se abre solo
        con cada recibo.
      </li>
    </ol>
  </section>
</template>
