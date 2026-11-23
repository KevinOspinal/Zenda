<!--
  Negocios de la consola de Zenda: todos, con su plan, su estado, hasta cuándo va y cuántos
  usuarios usan de su límite. Van primero los que vencen antes, para ver a quién cobrarle.
  - Arriba, contadores por estado que también filtran y un buscador al instante por nombre,
    ciudad o NIT (lo que coincide se resalta).
  - Tablet horizontal y PC: una tabla con encabezado. Celular: tarjetas.
  - Tocar un negocio abre su ficha. "Crear negocio" abre el formulario al lado (o desde abajo
    en el celular) y, al crearlo, lleva a su ficha.
-->
<script setup>
definePageMeta({ layout: 'consola' });

const toast = useToast();
const pantallaGrande = useMediaQuery('(min-width: 1024px)');
const negocios = useNegociosConsolaStore();
const { filtroEstado, busqueda } = storeToRefs(negocios);
negocios.cargar();

/** Nombre en plural de cada estado, para los contadores. */
const PLURAL_DE_ESTADO = Object.freeze({
  prueba: 'En prueba',
  al_dia: 'Al día',
  por_vencer: 'Por vencer',
  vencida: 'Vencidos',
  suspendida: 'Suspendidos',
});

const contadores = computed(() =>
  ORDEN_DE_ESTADOS.map((estado) => ({
    clave: estado,
    etiqueta: PLURAL_DE_ESTADO[estado],
    icono: ESTADOS_SUSCRIPCION[estado].icono,
    color: /** @type {'info' | 'success' | 'warning' | 'error'} */ (
      ESTADOS_SUSCRIPCION[estado].color
    ),
    cantidad: negocios.conteo[estado],
    // Los vencidos piden atención: hay que cobrarles antes de que se suspendan.
    latir: estado === 'vencida',
  })),
);

// ── Crear un negocio ──
const creando = ref(false);
/** @param {any} ficha */
async function alCrear(ficha) {
  creando.value = false;
  negocios.actualizar(ficha);
  toast.add({
    title: 'Negocio creado',
    description: `${ficha.nombre} prueba ${ficha.suscripcion.nombrePlan} hasta el ${formatearFechaDelPlan(ficha.suscripcion.venceEl)}.`,
    icon: 'i-lucide-circle-check',
    color: 'success',
  });
  await navigateTo(`/consola/negocios/${ficha.id}`);
}

/** Retraso de la cascada de entrada: las primeras doce filas, una tras otra. */
const retraso = (/** @type {number} */ indice) => `${Math.min(indice, 11) * 30}ms`;
</script>

<template>
  <div class="mx-auto max-w-7xl space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="text-pretty text-muted">Todos los negocios, su plan y hasta cuándo está pagado.</p>
      <UButton size="lg" icon="i-lucide-plus" label="Crear negocio" @click="creando = true" />
    </div>

    <!-- Cargando: los contadores y la lista con su forma. -->
    <div
      v-if="negocios.estadoCarga === 'cargando' || negocios.estadoCarga === 'sin_cargar'"
      class="space-y-5"
      aria-busy="true"
    >
      <div class="grid grid-cols-3 gap-2 lg:grid-cols-5">
        <USkeleton v-for="n in 5" :key="n" class="h-20 rounded-xl" />
      </div>
      <USkeleton class="h-11 w-full rounded-full sm:w-96" />
      <div class="space-y-3">
        <USkeleton v-for="n in 5" :key="n" class="h-24 rounded-xl lg:h-16" />
      </div>
    </div>

    <UEmpty
      v-else-if="negocios.estadoCarga === 'error'"
      icon="i-lucide-wifi-off"
      title="No pudimos cargar los negocios"
      :description="negocios.errorCarga"
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: negocios.cargar }]"
    />

    <UEmpty
      v-else-if="!negocios.negocios.length"
      icon="i-lucide-store"
      title="Aún no hay negocios"
      description="Crea el primero con su dueño y el plan que va a probar."
      :actions="[
        { label: 'Crear negocio', icon: 'i-lucide-plus', onClick: () => (creando = true) },
      ]"
    />

    <div v-else class="space-y-4">
      <div class="@container">
        <ContadoresFiltro
          v-model="filtroEstado"
          :contadores="contadores"
          etiqueta="Filtrar los negocios por estado"
        />
      </div>

      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <UInput
          v-model="busqueda"
          type="search"
          icon="i-lucide-search"
          size="lg"
          placeholder="Buscar por nombre, ciudad o NIT"
          aria-label="Buscar por nombre, ciudad o NIT"
          class="w-full sm:w-96"
        >
          <template v-if="busqueda" #trailing>
            <UButton
              color="neutral"
              variant="link"
              size="sm"
              icon="i-lucide-x"
              aria-label="Borrar la búsqueda"
              @click="busqueda = ''"
            />
          </template>
        </UInput>
        <p class="cifra text-sm text-muted" aria-live="polite">
          {{ negocios.visibles.length }} de {{ negocios.negocios.length }}
          {{ negocios.negocios.length === 1 ? 'negocio' : 'negocios' }}
        </p>
      </div>

      <UEmpty
        v-if="!negocios.visibles.length"
        icon="i-lucide-search-x"
        :title="
          busqueda.trim() ? 'Ningún negocio con ese nombre o NIT' : 'Ningún negocio en ese estado'
        "
        description="Prueba con otra búsqueda o mira todos los negocios."
        :actions="[{ label: 'Ver todos', icon: 'i-lucide-store', onClick: negocios.verTodos }]"
      />

      <!-- En tablet horizontal y PC, una tabla: las columnas las comparten el encabezado y las
           filas. En el celular, tarjetas separadas. -->
      <div
        v-else
        class="[--columnas-negocios:minmax(0,1.6fr)_minmax(0,1.5fr)_8.5rem_minmax(0,1.5fr)_9.5rem_1.25rem] lg:overflow-hidden lg:rounded-xl lg:bg-default lg:ring-1 lg:ring-default"
      >
        <div
          class="hidden grid-cols-(--columnas-negocios) gap-x-4 border-b border-default bg-elevated/50 px-5 py-2.5 text-xs font-semibold tracking-wide text-muted uppercase lg:grid"
          aria-hidden="true"
        >
          <span>Negocio</span>
          <span>Plan</span>
          <span>Estado</span>
          <span>Vigencia</span>
          <span>Usuarios</span>
        </div>
        <TransitionGroup
          tag="ul"
          name="tarjeta"
          type="transition"
          appear
          appear-from-class="tarjeta-aparece-desde"
          appear-active-class="tarjeta-aparece-activa"
          class="relative space-y-3 lg:space-y-0 lg:divide-y lg:divide-default"
          aria-label="Negocios"
          @before-leave="fijarAlSalir"
        >
          <li
            v-for="(negocio, indice) in negocios.visibles"
            :key="negocio.id"
            :style="{ '--retraso': retraso(indice) }"
          >
            <FilaNegocio :negocio="negocio" :busqueda="busqueda" />
          </li>
        </TransitionGroup>
      </div>
    </div>

    <USlideover
      v-model:open="creando"
      :side="pantallaGrande ? 'right' : 'bottom'"
      title="Crear negocio"
      description="El negocio, su dueño y el plan que prueba el primer mes."
      :ui="{ content: pantallaGrande ? 'sm:max-w-xl' : 'max-h-[92dvh]' }"
    >
      <template #body>
        <FormularioNuevoNegocio @creado="alCrear" @cancelar="creando = false" />
      </template>
    </USlideover>
  </div>
</template>
