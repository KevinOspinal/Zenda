<!--
  Contar el inventario de un restaurante: todos los productos que controlan inventario (las
  cervezas, las gaseosas, el agua...), agrupados como en la carta, con un campo para escribir
  cuántos hay. Un restaurante casi nunca tiene códigos de barras: por eso es una lista y no un
  escáner (el de SuperZenda está en ContarInventario).
  - Es a ciegas: no muestra lo que dice el sistema, así lo contado no se acomoda a lo esperado.
  - Lo que se deja vacío no se cuenta ni se ajusta. Cero vale: no quedó nada.
  - Lo contado lo guarda ContarInventario en el equipo hasta enviarlo.
-->
<script setup>
/** @typedef {import('~/utils/conteo.js').LineaDeConteo} LineaDeConteo */
/** @typedef {import('~/utils/inventario.js').ProductoDeInventario} ProductoDeInventario */

const props = defineProps({
  /** Lo contado hasta ahora (una línea por producto con algo escrito). */
  lineas: { type: /** @type {import('vue').PropType<LineaDeConteo[]>} */ (Array), required: true },
});

const emit = defineEmits({
  /**
   * Se escribió (o se borró) lo contado de un producto.
   * @param {ProductoDeInventario} _producto
   * @param {string} _contado Vacío si se borró.
   */
  cambiar: (_producto, _contado) => true,
});

const inventario = useInventarioStore();
if (inventario.estadoCarga !== 'listo') inventario.cargar();

const busqueda = ref('');
const lineaPorProducto = computed(
  () => new Map(props.lineas.map((linea) => [linea.productoId, linea])),
);

/**
 * Los productos por categoría de la carta, por nombre dentro de cada una. Al buscar, van todos
 * juntos.
 */
const grupos = computed(() => {
  const visibles = inventario.productos
    .filter((producto) => coincideBusqueda(producto.nombre, busqueda.value))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  if (busqueda.value.trim()) return [{ clave: 'busqueda', nombre: '', productos: visibles }];
  return agruparPorCategoria(visibles, inventario.categoriaPorProducto, 'Sin categoría');
});
const hayProductos = computed(() => grupos.value.some((grupo) => grupo.productos.length));

/**
 * El problema de lo escrito en un producto, o null (también si no se ha escrito nada).
 * @param {string} productoId
 */
function problema(productoId) {
  const linea = lineaPorProducto.value.get(productoId);
  return linea ? problemaDeContado(linea) : null;
}
</script>

<template>
  <div class="space-y-4">
    <UInput
      v-model="busqueda"
      icon="i-lucide-search"
      size="xl"
      class="w-full"
      placeholder="Buscar un producto"
      aria-label="Buscar un producto"
    />

    <div
      v-if="inventario.estadoCarga === 'cargando' || inventario.estadoCarga === 'sin_cargar'"
      class="space-y-2"
    >
      <USkeleton v-for="n in 6" :key="n" class="h-14 rounded-xl" />
    </div>

    <UEmpty
      v-else-if="inventario.estadoCarga === 'error'"
      icon="i-lucide-wifi-off"
      title="No pudimos traer los productos"
      description="Revisa la conexión e inténtalo de nuevo."
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: inventario.cargar }]"
      class="rounded-xl ring-1 ring-default"
    />

    <UEmpty
      v-else-if="!hayProductos"
      icon="i-lucide-clipboard-list"
      :title="busqueda ? 'Ningún producto se llama así' : 'Ningún producto controla inventario'"
      :description="
        busqueda
          ? 'Prueba con otra palabra.'
          : 'Actívalo en cada producto del menú (por ejemplo, las cervezas y gaseosas).'
      "
      class="rounded-xl ring-1 ring-default"
    />

    <section
      v-for="grupo in grupos"
      v-else
      :key="grupo.clave"
      class="space-y-2"
      :aria-label="grupo.nombre || 'Productos'"
    >
      <h3 v-if="grupo.nombre" class="text-sm font-semibold text-muted">{{ grupo.nombre }}</h3>
      <ul class="divide-y divide-default overflow-hidden rounded-xl bg-default ring-1 ring-default">
        <li
          v-for="producto in grupo.productos"
          :key="producto.id"
          class="flex items-center gap-3 px-4 py-2"
        >
          <UIcon
            :name="
              lineaPorProducto.has(producto.id) ? 'i-lucide-circle-check' : 'i-lucide-circle-dashed'
            "
            class="size-5 shrink-0"
            :class="lineaPorProducto.has(producto.id) ? 'text-success' : 'text-dimmed'"
            aria-hidden="true"
          />
          <div class="min-w-0 flex-1">
            <label
              :for="`contar-${producto.id}`"
              class="block truncate font-medium text-highlighted"
            >
              {{ producto.nombre }}
            </label>
            <p v-if="problema(producto.id)" class="text-xs text-error" role="alert">
              {{ problema(producto.id) }}
            </p>
          </div>
          <UInput
            :id="`contar-${producto.id}`"
            :model-value="lineaPorProducto.get(producto.id)?.contado ?? ''"
            inputmode="decimal"
            size="xl"
            class="w-28 shrink-0"
            :ui="{ base: 'text-right cifra' }"
            placeholder="—"
            :color="problema(producto.id) ? 'error' : 'primary'"
            :aria-invalid="Boolean(problema(producto.id))"
            @update:model-value="(valor) => emit('cambiar', producto, String(valor ?? ''))"
          />
        </li>
      </ul>
    </section>
  </div>
</template>
