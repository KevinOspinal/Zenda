<!--
  Un producto en el catálogo de SuperZenda: nombre y marca, su código de barras o su PLU, la
  categoría, el precio (por kilo en lo que se pesa), la ganancia sobre el costo y las
  existencias, con un aviso si está por agotarse. Al tocarlo se edita; el interruptor lo
  activa o lo desactiva.
-->
<script setup>
const props = defineProps({
  /** Producto como lo entrega GET /productos/buscar. */
  producto: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
  /** Nombre de su categoría. */
  categoria: { type: String, default: '' },
});

const emit = defineEmits({ editar: () => true, alternar: () => true });

const sesion = useSesionStore();

/** Lo que identifica al producto en la caja: su código (y cuántos más tiene) o su PLU. */
const identificador = computed(() => {
  const [primero, ...otros] = props.producto.codigos ?? [];
  if (primero) return otros.length ? `${primero} +${otros.length}` : primero;
  return props.producto.plu ? `PLU ${props.producto.plu}` : '';
});
const ganancia = computed(() => gananciaDelProducto(props.producto.precio, props.producto.costo));
const porAgotarse = computed(() => estaPorAgotarse(props.producto));
const conInventario = computed(() => props.producto.controlaStock && sesion.tiene('inventario'));
</script>

<template>
  <li
    class="flex items-center gap-3 rounded-xl bg-default p-3 ring-1 ring-default transition-colors hover:bg-elevated/50"
    :class="!producto.activo && 'opacity-60'"
  >
    <button
      type="button"
      class="grid min-w-0 flex-1 gap-x-4 gap-y-1 text-left lg:grid-cols-[minmax(0,1fr)_9rem_8rem_7rem] lg:items-center"
      :aria-label="`Editar ${producto.nombre}`"
      @click="emit('editar')"
    >
      <!-- Nombre, marca y código. -->
      <span class="min-w-0">
        <span class="block truncate font-semibold text-highlighted">{{ producto.nombre }}</span>
        <span class="flex min-w-0 items-center gap-2 text-sm text-muted">
          <span v-if="producto.marca" class="truncate">{{ producto.marca }}</span>
          <span
            v-if="identificador"
            class="inline-flex shrink-0 items-center gap-1 font-mono text-xs tabular-nums"
          >
            <UIcon
              :name="producto.codigos?.length ? 'i-lucide-barcode' : 'i-lucide-scale'"
              class="size-3.5"
            />
            {{ identificador }}
          </span>
        </span>
      </span>

      <!-- Categoría (solo en pantalla grande: en el celular ya se filtra por ella). -->
      <span class="hidden truncate text-sm text-muted lg:block">{{ categoria }}</span>

      <!-- Precio y ganancia. -->
      <span class="flex flex-wrap items-baseline gap-x-2 lg:block">
        <span class="cifra font-semibold text-primary">
          {{ precioConUnidad(formatearPesos(producto.precio), producto.unidad) }}
        </span>
        <span
          v-if="ganancia"
          class="cifra text-xs lg:block"
          :class="ganancia.porcentaje.greaterThan(0) ? 'text-success' : 'text-error'"
        >
          Gana {{ formatearPorcentaje(ganancia.porcentaje) }}
        </span>
      </span>

      <!-- Existencias. -->
      <span v-if="conInventario" class="lg:text-end">
        <UBadge
          :color="porAgotarse ? 'warning' : 'neutral'"
          variant="subtle"
          size="sm"
          :icon="porAgotarse ? 'i-lucide-triangle-alert' : 'i-lucide-package'"
          :label="formatearExistencias(producto.stock, producto.unidad)"
          :aria-label="`${porAgotarse ? 'Por agotarse: ' : 'Existencias: '}${formatearExistencias(producto.stock, producto.unidad)}`"
        />
      </span>
      <span v-else class="hidden lg:block" />
    </button>
    <USwitch
      :model-value="producto.activo"
      :aria-label="`${producto.activo ? 'Desactivar' : 'Activar'} ${producto.nombre}`"
      @update:model-value="emit('alternar')"
    />
  </li>
</template>
