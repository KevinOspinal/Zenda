<!--
  Ficha de un negocio en la consola de Zenda:
  - Quién es (nombre, NIT, ciudad, cómo factura y desde cuándo es cliente) y su estado.
  - Su plan y lo que incluye, con las acciones de Zenda: registrar pago, corregir, personalizar
    y suspender. Son los mismos formularios de la configuración del negocio; aquí guardan en
    este negocio con la sesión de la consola (ver useDestinoDelPlan). El negocio recibe el
    cambio en vivo.
  - Sus dueños (para escribirles), cuántos usuarios usa de su límite y la historia de su plan.
  La consola no ve la operación del negocio (pedidos, ventas, clientes).
-->
<script setup>
definePageMeta({
  layout: 'consola',
  titulo: 'Ficha del negocio',
  // Otra ficha es otra página: se vuelve a montar con su propio destino del plan.
  key: (ruta) => ruta.fullPath,
});

const ruta = useRoute();
const id = String(ruta.params.id);
const negocios = useNegociosConsolaStore();

// Los formularios del plan guardan en este negocio (y no en el de la sesión del negocio).
const ficha = ref(/** @type {any} */ (null));
proveerDestinoDelPlan(destinoDeLaConsola(id, () => ficha.value?.tipoNegocio));
/** cargando · listo · no_existe · error */
const estadoCarga = ref('cargando');
const errorCarga = ref('');

async function cargar() {
  estadoCarga.value = 'cargando';
  try {
    ficha.value = await useApiConsola().get(`/plataforma/negocios/${id}`);
    estadoCarga.value = 'listo';
  } catch (error) {
    // Un id que no es de ningún negocio (o que no es un id) es un negocio que no existe.
    if (error instanceof ErrorApi && (error.status === 404 || error.status === 422)) {
      estadoCarga.value = 'no_existe';
      return;
    }
    errorCarga.value = error instanceof Error ? error.message : MENSAJE_ERROR_GENERICO;
    estadoCarga.value = 'error';
  }
}
cargar();

useHead(() => ({
  title: ficha.value ? `${ficha.value.nombre} · Consola de Zenda` : undefined,
}));

/**
 * Después de un pago o de un cambio en su plan, la ficha y la lista quedan al día.
 * @param {any} guardada
 */
function alGuardar(guardada) {
  ficha.value = guardada;
  negocios.actualizar(guardada);
}
</script>

<template>
  <div class="mx-auto max-w-6xl space-y-5">
    <UButton
      to="/consola/negocios"
      color="neutral"
      variant="ghost"
      icon="i-lucide-arrow-left"
      label="Negocios"
      class="-ms-2.5"
    />

    <!-- Cargando: la ficha con su forma. -->
    <div v-if="estadoCarga === 'cargando'" class="space-y-5" aria-busy="true">
      <USkeleton class="h-28 rounded-xl" />
      <div class="grid gap-5 lg:grid-cols-3">
        <USkeleton class="h-80 rounded-xl lg:col-span-2" />
        <USkeleton class="h-56 rounded-xl" />
      </div>
    </div>

    <UEmpty
      v-else-if="estadoCarga === 'no_existe'"
      icon="i-lucide-store"
      :title="MENSAJES_DE_ERROR.NEGOCIO_NO_EXISTE"
      description="Puede que el enlace esté mal escrito. Búscalo en la lista de negocios."
      :actions="[
        { label: 'Ver los negocios', icon: 'i-lucide-arrow-left', to: '/consola/negocios' },
      ]"
    />

    <UEmpty
      v-else-if="estadoCarga === 'error'"
      icon="i-lucide-wifi-off"
      title="No pudimos cargar el negocio"
      :description="errorCarga"
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cargar }]"
    />

    <template v-else-if="ficha">
      <EncabezadoFicha :negocio="ficha" />

      <!-- PC: el plan y la historia a la izquierda, dueños y usuarios a la derecha. Celular: el
           plan, luego dueños y usuarios, y al final la historia (que puede ser larga). -->
      <div class="grid items-start gap-5 lg:grid-cols-3">
        <PlanDelNegocio :negocio="ficha" en-la-consola class="min-w-0 lg:col-span-2">
          <template #acciones>
            <SuscripcionDeZenda :negocio="ficha" @guardado="alGuardar" />
          </template>
        </PlanDelNegocio>

        <aside class="space-y-5 lg:sticky lg:top-22 lg:col-start-3 lg:row-span-2 lg:row-start-1">
          <DuenosDelNegocio :duenos="ficha.duenos" />
          <section class="space-y-3 rounded-xl bg-default p-5 ring-1 ring-default">
            <h2 class="text-lg font-semibold text-highlighted">Usuarios</h2>
            <UsoDeUsuarios :usuarios="ficha.usuarios" detallado />
          </section>
        </aside>

        <HistoriaDelPlan :movimientos="ficha.historialDelPlan" class="min-w-0 lg:col-span-2" />
      </div>
    </template>
  </div>
</template>
