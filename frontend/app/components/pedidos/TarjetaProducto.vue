<!--
  Producto del menú para tomar pedidos.
  - Tocar la tarjeta agrega una unidad (con una vibración leve en celulares Android). Si el
    plato tiene algo obligatorio por elegir (por ejemplo, el término), abre sus opciones.
  - El botón de nota abre las opciones: término, adiciones, cantidad y notas para la cocina.
  - Un contador muestra cuántas van en el pedido y salta un poco al cambiar.
  - Sus promociones de ahora, en verde ("2x1 hasta 7:00 p. m."), y lo que le falta a la mesa para
    completarlas ("Con 1 más, 1 sale gratis"), para que el mesero las ofrezca.
  Los productos no tienen foto: se muestra el ícono y el tono de su categoría.
-->
<script setup>
/**
 * @typedef {{ id: string, nombre: string, descripcion?: string | null, precio: string,
 *   grupos?: import('~/utils/opciones.js').GrupoDelMenu[] }} Producto
 */
/** @typedef {{ icono: string, fondo: string, texto: string }} AparienciaCategoria */

const props = defineProps({
  producto: { type: /** @type {import('vue').PropType<Producto>} */ (Object), required: true },
  apariencia: {
    type: /** @type {import('vue').PropType<AparienciaCategoria>} */ (Object),
    required: true,
  },
  /** Unidades de este producto que ya están en el pedido. */
  cantidad: { type: Number, default: 0 },
  /** Las promociones que rigen ahora en este producto. */
  promociones: {
    type: /** @type {import('vue').PropType<import('~/utils/promociones.js').PromocionEnElMenu[]>} */ (
      Array
    ),
    default: () => [],
  },
});

const emit = defineEmits({
  /** @param {Producto} _producto */
  agregar: (_producto) => true,
  /** @param {Producto} _producto */
  personalizar: (_producto) => true,
});

// Vibración muy corta al agregar: confirma el toque sin mirar la pantalla.
// Se puede apagar desde el perfil.
const preferencias = usePreferenciasStore();
const { vibrate, isSupported } = useVibrate({ pattern: [12] });

const tieneOpciones = computed(() => Boolean(props.producto.grupos?.length));
/** Hay que elegir algo antes de agregarlo: el toque abre las opciones. */
const debeElegir = computed(() => requiereElegir(props.producto));

/** Lo que dice el botón a un lector de pantalla, con sus promociones. */
const etiquetaDelBoton = computed(() =>
  [
    `${debeElegir.value ? 'Elegir opciones de' : 'Agregar'} ${props.producto.nombre}, ${formatearPesos(props.producto.precio)}`,
    ...props.promociones.map((promocion) =>
      [`${promocion.nombre}: ${promocion.etiqueta}`, promocion.falta].filter(Boolean).join('. '),
    ),
  ].join('. '),
);

function agregar() {
  if (debeElegir.value) {
    emit('personalizar', props.producto);
    return;
  }
  if (preferencias.vibracion && isSupported.value) vibrate();
  emit('agregar', props.producto);
}
</script>

<template>
  <div
    class="relative flex items-stretch rounded-xl bg-default ring-1 ring-default transition hover:ring-accented"
  >
    <button
      type="button"
      class="flex min-h-20 flex-1 items-center gap-3 rounded-xl p-3 text-left transition focus-visible:outline-2 focus-visible:outline-primary active:scale-[0.98] motion-reduce:transition-none"
      :aria-label="etiquetaDelBoton"
      @click="agregar"
    >
      <span class="grid size-14 shrink-0 place-items-center rounded-lg" :class="apariencia.fondo">
        <UIcon :name="apariencia.icono" class="size-7" :class="apariencia.texto" />
      </span>
      <span class="min-w-0 flex-1">
        <span class="block leading-snug font-semibold text-highlighted">{{ producto.nombre }}</span>
        <span v-if="producto.descripcion" class="line-clamp-2 text-sm text-muted">
          {{ producto.descripcion }}
        </span>
        <span class="mt-1 flex flex-wrap items-center gap-x-2">
          <span class="cifra font-semibold text-primary">{{
            formatearPesos(producto.precio)
          }}</span>
          <span v-if="tieneOpciones" class="flex items-center gap-1 text-xs text-muted">
            <UIcon name="i-lucide-list-checks" class="size-3.5" />
            {{ debeElegir ? 'Elige opciones' : 'Con opciones' }}
          </span>
        </span>
        <span
          v-for="promocion in promociones"
          :key="promocion.id"
          class="mt-1 block text-xs font-medium"
          :title="promocion.nombre"
        >
          <span class="flex items-center gap-1 text-success">
            <UIcon name="i-lucide-tag" class="size-3.5 shrink-0" />
            <span class="truncate">{{ promocion.etiqueta }}</span>
          </span>
          <span v-if="promocion.falta" class="mt-0.5 flex items-center gap-1 text-highlighted">
            <UIcon name="i-lucide-gift" class="size-3.5 shrink-0 text-success" />
            {{ promocion.falta }}
          </span>
        </span>
      </span>
    </button>

    <div class="flex items-center pe-2">
      <UButton
        :icon="tieneOpciones ? 'i-lucide-sliders-horizontal' : 'i-lucide-message-square-plus'"
        color="neutral"
        variant="ghost"
        class="size-11 justify-center"
        :aria-label="`Agregar ${producto.nombre} con ${tieneOpciones ? 'opciones, ' : ''}nota o cantidad`"
        @click="emit('personalizar', producto)"
      />
    </div>

    <!-- Cuántas van en el pedido. El :key reinicia la animación de entrada en cada cambio. -->
    <Transition
      enter-from-class="scale-150 opacity-0"
      enter-active-class="transition duration-200 motion-reduce:transition-none"
    >
      <span
        v-if="cantidad > 0"
        :key="cantidad"
        class="cifra absolute -top-2 -left-2 grid h-7 min-w-7 place-items-center rounded-full bg-primary px-1.5 text-sm font-bold text-inverted shadow-md"
        aria-hidden="true"
      >
        ×{{ formatearCantidad(cantidad) }}
      </span>
    </Transition>
  </div>
</template>
