<!--
  Las cajas del supermercado (SuperZenda), para el dueño y el administrador: agregar una,
  renombrarla y activarla o desactivarla. Una caja no se borra (sus turnos la nombran): se
  desactiva y deja de salir para vender. El plan limita cuántas puede haber activas.
  Las reglas las pone el API: no se desactiva una caja abierta (CAJA_ABIERTA) y no se pasa del
  límite del plan (LIMITE_DE_CAJAS).
-->
<script setup>
const cajas = useCajasStore();
const toast = useToast();

onMounted(() => cajas.estado !== 'listo' && cajas.cargar());

/** Primero las activas, cada grupo en su orden. */
const ordenadas = computed(() =>
  [...cajas.lista].sort((a, b) => Number(b.activa) - Number(a.activa) || a.orden - b.orden),
);
const cupo = computed(() =>
  cajas.limite === null
    ? `${cajas.activas.length} ${cajas.activas.length === 1 ? 'caja activa' : 'cajas activas'}`
    : `${cajas.activas.length} de ${cajas.limite} cajas activas`,
);

// ── Agregar ──
const nombreNuevo = ref('');
const agregando = ref(false);
/** El nombre que se propone: el siguiente número que no exista. */
const nombreSugerido = computed(() => {
  const nombres = new Set(cajas.lista.map((una) => una.nombre.toLowerCase()));
  let numero = cajas.lista.length + 1;
  while (nombres.has(`caja ${numero}`)) numero += 1;
  return `Caja ${numero}`;
});

async function agregar() {
  const nombre = nombreNuevo.value.trim() || nombreSugerido.value;
  agregando.value = true;
  try {
    await cajas.crear({ nombre });
    nombreNuevo.value = '';
    toast.add({ title: `${nombre} agregada`, icon: 'i-lucide-circle-check', color: 'success' });
  } catch (fallo) {
    avisarError(fallo);
  } finally {
    agregando.value = false;
  }
}

// ── Renombrar ──
const renombrandoId = ref('');
const nombreEditado = ref('');
/** @param {import('~/stores/cajas.js').Caja} una */
function empezarARenombrar(una) {
  renombrandoId.value = una.id;
  nombreEditado.value = una.nombre;
}
const guardandoId = ref('');
/** @param {import('~/stores/cajas.js').Caja} una */
async function renombrar(una) {
  const nombre = nombreEditado.value.trim();
  if (!nombre || nombre === una.nombre) {
    renombrandoId.value = '';
    return;
  }
  guardandoId.value = una.id;
  try {
    await cajas.actualizar(una.id, { nombre });
    renombrandoId.value = '';
  } catch (fallo) {
    avisarError(fallo);
  } finally {
    guardandoId.value = '';
  }
}

// ── Activar y desactivar ──
/**
 * @param {import('~/stores/cajas.js').Caja} una
 * @param {boolean} activa
 */
async function cambiarActiva(una, activa) {
  guardandoId.value = una.id;
  try {
    await cajas.actualizar(una.id, { activa });
    toast.add({
      title: activa ? `${una.nombre} activa` : `${una.nombre} desactivada`,
      description: activa
        ? undefined
        : 'Ya no sale para vender. Sus turnos quedan en el historial.',
      icon: 'i-lucide-circle-check',
      color: 'success',
    });
  } catch (fallo) {
    avisarError(fallo);
  } finally {
    guardandoId.value = '';
  }
}

/** @param {unknown} fallo */
function avisarError(fallo) {
  toast.add({
    title: fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO,
    icon: 'i-lucide-circle-alert',
    color: 'error',
  });
}
</script>

<template>
  <section class="space-y-4" aria-labelledby="administrar-cajas-titulo">
    <header class="flex flex-wrap items-baseline justify-between gap-2">
      <div>
        <h2 id="administrar-cajas-titulo" class="text-lg font-semibold text-highlighted">Cajas</h2>
        <p class="text-sm text-muted">Cada equipo de caja elige cuál es la suya.</p>
      </div>
      <UBadge
        :label="cupo"
        :color="cajas.enElLimite ? 'warning' : 'neutral'"
        variant="subtle"
        icon="i-lucide-calculator"
      />
    </header>

    <div v-if="cajas.estado === 'cargando' || cajas.estado === 'sin_cargar'" class="space-y-2">
      <USkeleton v-for="n in 3" :key="n" class="h-14 rounded-xl" />
    </div>
    <UAlert
      v-else-if="cajas.estado === 'error'"
      color="warning"
      variant="subtle"
      icon="i-lucide-wifi-off"
      title="No pudimos traer las cajas"
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cajas.cargar }]"
    />

    <template v-else>
      <ul class="divide-y divide-default rounded-xl ring-1 ring-default">
        <li v-for="una in ordenadas" :key="una.id" class="flex items-center gap-3 px-4 py-3">
          <UIcon
            :name="una.activa ? 'i-lucide-calculator' : 'i-lucide-archive'"
            class="size-5 shrink-0"
            :class="una.activa ? 'text-primary' : 'text-dimmed'"
          />

          <form
            v-if="renombrandoId === una.id"
            class="flex min-w-0 flex-1 gap-2"
            @submit.prevent="renombrar(una)"
          >
            <UInput
              v-model="nombreEditado"
              :maxlength="40"
              autofocus
              class="min-w-0 flex-1"
              :aria-label="`Nuevo nombre de ${una.nombre}`"
              @keydown.esc="renombrandoId = ''"
            />
            <UButton
              type="submit"
              icon="i-lucide-check"
              aria-label="Guardar el nombre"
              :loading="guardandoId === una.id"
            />
          </form>
          <div v-else class="min-w-0 flex-1">
            <p class="truncate font-medium" :class="una.activa ? 'text-highlighted' : 'text-muted'">
              {{ una.nombre }}
            </p>
            <p class="text-xs text-pretty text-muted">
              {{
                !una.activa
                  ? 'Desactivada'
                  : una.turno
                    ? `Abierta por ${una.turno.abiertoPor.nombre}: ciérrala para desactivarla`
                    : 'Cerrada'
              }}
            </p>
          </div>

          <UButton
            v-if="renombrandoId !== una.id"
            icon="i-lucide-pencil"
            color="neutral"
            variant="ghost"
            :aria-label="`Renombrar ${una.nombre}`"
            @click="empezarARenombrar(una)"
          />
          <USwitch
            :model-value="una.activa"
            :disabled="Boolean(una.turno) || guardandoId === una.id"
            :loading="guardandoId === una.id && renombrandoId !== una.id"
            :aria-label="una.activa ? `Desactivar ${una.nombre}` : `Activar ${una.nombre}`"
            @update:model-value="(activa) => cambiarActiva(una, Boolean(activa))"
          />
        </li>
      </ul>

      <form class="flex flex-wrap gap-2" @submit.prevent="agregar">
        <UInput
          v-model="nombreNuevo"
          :placeholder="nombreSugerido"
          :maxlength="40"
          :disabled="cajas.enElLimite"
          class="min-w-0 flex-1"
          aria-label="Nombre de la caja nueva"
        />
        <UButton
          type="submit"
          icon="i-lucide-plus"
          label="Agregar caja"
          :loading="agregando"
          :disabled="cajas.enElLimite"
        />
      </form>
      <p v-if="cajas.enElLimite" class="text-sm text-muted">
        Tu plan permite {{ cajas.limite }} cajas activas. Desactiva una o habla con Zenda para
        ampliar el plan.
      </p>
    </template>
  </section>
</template>
