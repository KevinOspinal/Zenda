<!--
  La historia del plan de un negocio en su ficha: su creación, sus pagos y los cambios a su plan,
  de lo más reciente a lo más antiguo, en una línea de tiempo. Cada movimiento dice qué pasó,
  quién lo hizo (una cuenta de Zenda desde la consola o el administrador de Zenda del negocio) y
  cuándo, y lo de antes y lo de ahora. Se ven los cinco más recientes; los anteriores, al pedirlos.
-->
<script setup>
/**
 * @typedef {object} Movimiento
 * @property {string} fecha
 * @property {string} accion
 * @property {{ nombre: string | null, desdeLaConsola: boolean }} autor
 * @property {Record<string, unknown> | null} detalle
 */

const props = defineProps({
  movimientos: {
    type: /** @type {import('vue').PropType<Movimiento[]>} */ (Array),
    required: true,
  },
});

/** Cuántos se ven antes de pedir todos. */
const VISIBLES_AL_INICIO = 5;
const todos = ref(false);
const visibles = computed(() =>
  todos.value ? props.movimientos : props.movimientos.slice(0, VISIBLES_AL_INICIO),
);
const ocultos = computed(() => props.movimientos.length - VISIBLES_AL_INICIO);

/** @param {string} accion */
const aparienciaDe = (accion) =>
  ACCIONES_AUDITORIA[accion] ?? { etiqueta: accion, color: 'neutral', icono: 'i-lucide-history' };
</script>

<template>
  <section class="space-y-4 rounded-xl bg-default p-5 ring-1 ring-default">
    <div>
      <h2 class="text-lg font-semibold text-highlighted">Historia del plan</h2>
      <p class="text-sm text-muted">
        Creación, pagos y cambios, de lo más reciente a lo más antiguo.
      </p>
    </div>

    <UEmpty
      v-if="!movimientos.length"
      variant="naked"
      icon="i-lucide-history"
      title="Aún no hay movimientos"
      description="Aquí quedan los pagos y los cambios a su plan."
    />

    <ol v-else class="relative space-y-3 border-s-2 border-default ps-6">
      <li v-for="(movimiento, indice) in visibles" :key="indice" class="relative">
        <span
          class="absolute -start-[2.15rem] top-3 grid size-7 place-items-center rounded-full bg-default ring-2 ring-default"
        >
          <UIcon :name="aparienciaDe(movimiento.accion).icono" class="size-4 text-toned" />
        </span>
        <div class="space-y-2 rounded-xl bg-elevated/40 p-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <ChipEstado :apariencia="aparienciaDe(movimiento.accion)" tamano="sm" />
            <time :datetime="movimiento.fecha" class="text-sm text-muted">
              {{ formatearFechaYHora(movimiento.fecha) }}
            </time>
          </div>
          <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-toned">
            {{ movimiento.autor.nombre ?? 'Alguien' }}
            <UBadge
              v-if="movimiento.autor.desdeLaConsola"
              color="primary"
              variant="soft"
              size="sm"
              icon="i-lucide-shield-check"
              label="Consola"
            />
            <span v-else class="text-muted">· administrador de Zenda del negocio</span>
          </p>
          <dl class="space-y-1 text-sm">
            <div
              v-for="linea in lineasDelMovimiento(movimiento.detalle)"
              :key="linea.nombre"
              class="sm:flex sm:gap-2"
            >
              <dt class="text-xs text-muted sm:w-28 sm:shrink-0 sm:text-sm">{{ linea.nombre }}</dt>
              <dd class="min-w-0 text-highlighted">{{ linea.valor }}</dd>
            </div>
          </dl>
        </div>
      </li>
    </ol>

    <UButton
      v-if="ocultos > 0"
      color="neutral"
      variant="outline"
      block
      :icon="todos ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
      :label="
        todos
          ? 'Ver solo los más recientes'
          : ocultos === 1
            ? 'Ver el anterior'
            : `Ver los ${ocultos} anteriores`
      "
      @click="todos = !todos"
    />
  </section>
</template>
