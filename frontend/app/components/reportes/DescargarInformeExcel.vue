<!--
  "Descargar Excel" de los reportes de SuperZenda: el informe del periodo elegido en un libro
  de Excel (resumen, ventas por día, productos, margen, cierres de caja, medios de pago, y
  devoluciones y mermas). Lo arma el backend (GET /reportes/excel).
  Viene en los planes Super y Super Pro (módulo reportes_excel). Sin él, el botón lleva un
  candado y abre "Esto viene en el plan…", para que el dueño sepa cómo tenerlo.
-->
<script setup>
const props = defineProps({
  /** El periodo que se ve en los reportes: { desde, hasta } en AAAA-MM-DD. */
  rango: {
    type: /** @type {import('vue').PropType<import('~/utils/periodos.js').Rango>} */ (Object),
    required: true,
  },
});

const sesion = useSesionStore();
const toast = useToast();
const conElModulo = computed(() => sesion.tiene('reportes_excel'));
const descargando = ref(false);
const avisoDelPlan = ref(false);

async function descargar() {
  if (!conElModulo.value) {
    avisoDelPlan.value = true;
    return;
  }
  descargando.value = true;
  try {
    const consulta = new URLSearchParams({ desde: props.rango.desde, hasta: props.rango.hasta });
    const nombre = nombreDelInforme(props.rango);
    guardarArchivo(await useApi().descargar(`/reportes/excel?${consulta}`), nombre);
    toast.add({
      title: 'Informe descargado',
      description: nombre,
      icon: 'i-lucide-circle-check',
      color: 'success',
    });
  } catch (fallo) {
    toast.add({
      title: fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO,
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
  } finally {
    descargando.value = false;
  }
}
</script>

<template>
  <UButton
    size="lg"
    color="neutral"
    variant="outline"
    icon="i-lucide-file-spreadsheet"
    :trailing-icon="conElModulo ? undefined : 'i-lucide-lock'"
    :loading="descargando"
    :label="descargando ? 'Preparando el Excel…' : 'Descargar Excel'"
    class="min-h-11"
    @click="descargar"
  />

  <UModal v-model:open="avisoDelPlan" title="Reportes en Excel">
    <template #content>
      <ModuloNoIncluido
        modulo="reportes_excel"
        icono="i-lucide-file-spreadsheet"
        en-ventana
        @cerrar="avisoDelPlan = false"
      />
    </template>
  </UModal>
</template>
