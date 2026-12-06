<!--
  Una promoción en la lista: su nombre y estado, el producto con su precio, cómo se lee
  ("Lleve 3 pague 2"), sus fechas y, en un restaurante, sus días y su franja ("Viernes, de
  5:00 p. m. a 7:00 p. m."). La gerencia la cambia, la pausa o la reanuda y la elimina desde el
  menú de la fila.
-->
<script setup>
const props = defineProps({
  /** Como la manda GET /promociones. */
  promocion: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
  gestiona: { type: Boolean, default: false },
});

const emit = defineEmits({ editar: () => true, pausar: () => true, eliminar: () => true });

const unidad = computed(() => props.promocion.producto.unidad ?? 'unidad');
const apariencia = computed(
  () =>
    ESTADOS_PROMOCION[/** @type {keyof typeof ESTADOS_PROMOCION} */ (props.promocion.estado)] ??
    ESTADOS_PROMOCION.vigente,
);

/** "Del 1 al 15 de diciembre", "Desde el 1 de diciembre", "Sin fecha final". */
const fechas = computed(() => {
  const { desde, hasta } = props.promocion;
  /** @param {string} dia */
  const texto = (dia) =>
    new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${dia}T00:00:00Z`),
    );
  if (desde && hasta) return `Del ${texto(desde)} al ${texto(hasta)}`;
  if (desde) return `Desde el ${texto(desde)}`;
  if (hasta) return `Hasta el ${texto(hasta)}`;
  return 'Sin fecha final';
});

/** Sus días y su franja; '' si rige todo el día, todos los días. */
const horario = computed(() => describirHorario(props.promocion));

const acciones = computed(() => [
  [
    { label: 'Cambiar', icon: 'i-lucide-pencil', onSelect: () => emit('editar') },
    {
      label: props.promocion.activa ? 'Pausar' : 'Reanudar',
      icon: props.promocion.activa ? 'i-lucide-pause' : 'i-lucide-play',
      onSelect: () => emit('pausar'),
    },
  ],
  [
    {
      label: 'Eliminar',
      icon: 'i-lucide-trash-2',
      color: 'error',
      onSelect: () => emit('eliminar'),
    },
  ],
]);
</script>

<template>
  <div class="flex items-center gap-3 px-4 py-3">
    <div class="min-w-0 flex-1 space-y-1">
      <div class="flex flex-wrap items-center gap-2">
        <p class="truncate font-semibold text-highlighted">{{ promocion.nombre }}</p>
        <ChipEstado :apariencia="apariencia" tamano="sm" />
      </div>
      <p class="cifra truncate text-sm text-toned">
        {{ describirPromocion(promocion, unidad) }}
        <span class="text-muted">
          · {{ promocion.producto.nombre }}
          {{ precioConUnidad(formatearPesos(promocion.producto.precio), unidad) }}
        </span>
      </p>
      <p class="text-sm text-muted">{{ fechas }}</p>
      <p v-if="horario" class="flex items-start gap-1.5 text-sm text-toned">
        <UIcon name="i-lucide-clock" class="mt-0.5 size-4 shrink-0 text-muted" />
        {{ horario }}
      </p>
    </div>
    <UDropdownMenu v-if="gestiona" :items="acciones" :content="{ align: 'end' }">
      <UButton
        icon="i-lucide-ellipsis-vertical"
        color="neutral"
        variant="ghost"
        size="lg"
        :aria-label="`Opciones de ${promocion.nombre}`"
      />
    </UDropdownMenu>
  </div>
</template>
