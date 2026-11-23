<!--
  Historial de la consola de Zenda: qué hizo cada cuenta de Zenda y cuándo (negocios creados,
  pagos, cambios al plan de un negocio, planes creados y editados, y las cuentas de Zenda que se
  crean o cambian en el servidor). Los registros no se editan ni se borran.
  - Arriba, los filtros en una fila: tipo, cuenta y fechas.
  - Los registros van por día, de lo más reciente a lo más antiguo. Cada uno lleva a lo que
    cambió y abre su detalle (lo de antes y lo de ahora).
  - El API trae los 200 más recientes: si se llega a ese tope, se dice cómo ver los anteriores.
-->
<script setup>
definePageMeta({ layout: 'consola' });

/** @typedef {import('~/utils/historialConsola.js').RegistroDelHistorial} RegistroDelHistorial */

const tipo = ref('todo');
const cuentaId = ref('todas');
const desde = ref('');
const hasta = ref('');

const registros = ref(/** @type {RegistroDelHistorial[]} */ ([]));
/** cargando · listo · error */
const estadoCarga = ref('cargando');
const errorCarga = ref('');

/**
 * Las cuentas que han aparecido, para el filtro. Se van sumando: filtrar por una no hace
 * desaparecer las demás de la lista.
 */
const cuentasVistas = ref(/** @type {{ id: string, nombre: string }[]} */ ([]));
const opcionesCuenta = computed(() => [
  { value: 'todas', label: 'Todas las cuentas' },
  ...cuentasVistas.value.map((cuenta) => ({ value: cuenta.id, label: cuenta.nombre })),
]);
const opcionesTipo = TIPOS_DEL_HISTORIAL.map(({ value, label }) => ({ value, label }));

const hayFiltros = computed(
  () => tipo.value !== 'todo' || cuentaId.value !== 'todas' || desde.value || hasta.value,
);
function limpiarFiltros() {
  tipo.value = 'todo';
  cuentaId.value = 'todas';
  desde.value = '';
  hasta.value = '';
}

/** Para no mostrar una respuesta vieja si los filtros cambian mientras se carga. */
let consulta = 0;
async function cargar() {
  const esta = ++consulta;
  estadoCarga.value = 'cargando';
  try {
    const respuesta = await useApiConsola().get('/plataforma/historial', {
      ...TIPOS_DEL_HISTORIAL.find((opcion) => opcion.value === tipo.value)?.filtro,
      ...(cuentaId.value !== 'todas' ? { cuentaId: cuentaId.value } : {}),
      ...(desde.value ? { desde: desde.value } : {}),
      ...(hasta.value ? { hasta: hasta.value } : {}),
    });
    if (esta !== consulta) return;
    registros.value = respuesta.registros;
    cuentasVistas.value = cuentasDelHistorial([
      ...cuentasVistas.value.map((cuenta) => ({ cuenta })),
      ...respuesta.registros,
    ]);
    estadoCarga.value = 'listo';
  } catch (fallo) {
    if (esta !== consulta) return;
    errorCarga.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    estadoCarga.value = 'error';
  }
}
cargar();
watch([tipo, cuentaId, desde, hasta], cargar);

const dias = computed(() => agruparHistorialPorDia(registros.value));
const enElTope = computed(() => registros.value.length >= MAXIMO_DEL_HISTORIAL);
</script>

<template>
  <div class="mx-auto max-w-4xl space-y-5">
    <p class="text-pretty text-muted">
      Qué hizo cada cuenta de Zenda y cuándo. Los registros no se pueden editar ni borrar.
    </p>

    <!-- Filtros: en el celular, las fechas lado a lado; en PC, todo en una fila. -->
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-[1.3fr_1fr_auto_auto_auto] lg:items-end">
      <UFormField label="Tipo" class="col-span-2 sm:col-span-1">
        <USelect v-model="tipo" :items="opcionesTipo" size="lg" class="w-full" />
      </UFormField>
      <UFormField label="Cuenta" class="col-span-2 sm:col-span-1">
        <USelect v-model="cuentaId" :items="opcionesCuenta" size="lg" class="w-full" />
      </UFormField>
      <UFormField label="Desde">
        <UInput v-model="desde" type="date" size="lg" class="w-full" :max="hasta || undefined" />
      </UFormField>
      <UFormField label="Hasta">
        <UInput v-model="hasta" type="date" size="lg" class="w-full" :min="desde || undefined" />
      </UFormField>
      <UButton
        v-if="hayFiltros"
        color="neutral"
        variant="ghost"
        size="lg"
        icon="i-lucide-x"
        label="Limpiar"
        class="justify-self-start"
        @click="limpiarFiltros"
      />
    </div>

    <div v-if="estadoCarga === 'cargando' && !registros.length" class="space-y-3" aria-busy="true">
      <USkeleton class="h-5 w-24" />
      <USkeleton v-for="n in 5" :key="n" class="h-24 rounded-xl" />
    </div>

    <UEmpty
      v-else-if="estadoCarga === 'error'"
      icon="i-lucide-wifi-off"
      title="No pudimos cargar el historial"
      :description="errorCarga"
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cargar }]"
    />

    <UEmpty
      v-else-if="!registros.length"
      icon="i-lucide-history"
      :title="hayFiltros ? 'Nada con estos filtros' : 'Aún no hay nada en el historial'"
      :description="
        hayFiltros
          ? 'Prueba con otras fechas u otro tipo.'
          : 'Aquí quedan los negocios creados, los pagos y los cambios a los planes.'
      "
      :actions="
        hayFiltros
          ? [{ label: 'Limpiar filtros', icon: 'i-lucide-x', onClick: limpiarFiltros }]
          : []
      "
    />

    <div
      v-else
      class="space-y-6 transition-opacity"
      :class="{ 'opacity-60': estadoCarga === 'cargando' }"
    >
      <section v-for="dia in dias" :key="dia.dia" :aria-labelledby="`dia-${dia.dia}`">
        <h2
          :id="`dia-${dia.dia}`"
          class="sticky top-16 z-10 -mx-1 mb-3 bg-default/90 px-1 py-1.5 text-sm font-semibold text-highlighted backdrop-blur first-letter:uppercase"
        >
          {{ dia.titulo }}
        </h2>
        <ol class="relative space-y-3 border-s-2 border-default ps-6">
          <RegistroDelHistorial
            v-for="registro in dia.registros"
            :key="registro.id"
            :registro="registro"
          />
        </ol>
      </section>

      <p
        v-if="enElTope"
        class="flex items-start gap-2 rounded-xl bg-elevated/50 p-4 text-sm text-pretty text-muted"
      >
        <UIcon name="i-lucide-info" class="mt-0.5 size-4 shrink-0" />
        Se ven los {{ MAXIMO_DEL_HISTORIAL }} registros más recientes. Para ver los anteriores, usa
        las fechas.
      </p>
    </div>
  </div>
</template>
