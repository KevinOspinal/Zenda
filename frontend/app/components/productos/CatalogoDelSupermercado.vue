<!--
  Los productos de un supermercado (SuperZenda): miles, así que se buscan en el API por
  páginas, por nombre, marca, código de barras o PLU, y se filtran por categoría y estado.
  Desde aquí se crean y editan, se importan y descargan en Excel y se cambian los precios en
  bloque. El interruptor de cada uno lo activa o lo desactiva al instante.
-->
<script setup>
const toast = useToast();
const catalogo = useCatalogoStore();
const menuParaVender = useMenuStore();
const pantallaGrande = useMediaQuery('(min-width: 1024px)');

// La búsqueda se envía cuando se deja de escribir (o al instante si se escaneó un código).
const texto = ref(catalogo.filtros.texto);
watchDebounced(
  texto,
  (valor) => {
    if (valor !== catalogo.filtros.texto) catalogo.filtrar({ texto: valor });
  },
  { debounce: 300 },
);

/** Valor de "Todas las categorías" en el filtro (un USelect no acepta un valor vacío). */
const TODAS = 'todas';
const opcionesCategoria = computed(() => [
  { value: TODAS, label: 'Todas las categorías' },
  ...catalogo.categorias.map((categoria) => ({ value: categoria.id, label: categoria.nombre })),
]);
const nombreDeCategoria = computed(
  () => new Map(catalogo.categorias.map((categoria) => [categoria.id, categoria.nombre])),
);
const categoriaFiltrada = computed(() =>
  catalogo.categorias.find((categoria) => categoria.id === catalogo.filtros.categoriaId),
);

catalogo.cargar();

/** Después de un cambio: recargar la lista y el catálogo con el que se vende. */
function alCambiar() {
  catalogo.cargarCategorias().catch(() => {});
  catalogo.buscar();
  menuParaVender.cargar({ forzar: true });
}

/** @param {unknown} fallo */
function avisarError(fallo) {
  toast.add({
    title: fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO,
    icon: 'i-lucide-circle-alert',
    color: 'error',
  });
}

// Activar o desactivar al instante (con reversión si falla).
/** @param {any} producto */
async function alternarActivo(producto) {
  producto.activo = !producto.activo;
  try {
    await useApi().patch(`/productos/${producto.id}`, { activo: producto.activo });
    menuParaVender.cargar({ forzar: true });
  } catch (fallo) {
    producto.activo = !producto.activo;
    avisarError(fallo);
  }
}

// Paneles.
const panelProducto = ref(false);
const productoEditado = ref(/** @type {any} */ (null));
const panelCategoria = ref(false);
const categoriaEditada = ref(/** @type {any} */ (null));
const panelImportar = ref(false);
const panelPrecios = ref(false);
const descargando = ref(false);

/** @param {any} producto */
function editarProducto(producto) {
  productoEditado.value = producto;
  panelProducto.value = true;
}
/** @param {any} producto */
function alGuardarProducto(producto) {
  panelProducto.value = false;
  catalogo.actualizarEnLista(producto);
  toast.add({
    title: 'Producto guardado',
    description: producto.nombre,
    icon: 'i-lucide-circle-check',
    color: 'success',
  });
  alCambiar();
}
/** @param {any} categoria */
function editarCategoria(categoria) {
  categoriaEditada.value = categoria;
  panelCategoria.value = true;
}
function alGuardarCategoria() {
  panelCategoria.value = false;
  alCambiar();
}
/** @param {any} resumen */
function alImportar(resumen) {
  panelImportar.value = false;
  const guardados = resumen.nuevos + resumen.actualizados;
  toast.add({
    title: `${formatearCantidad(guardados)} ${guardados === 1 ? 'producto importado' : 'productos importados'}`,
    description: `${formatearCantidad(resumen.nuevos)} nuevos y ${formatearCantidad(resumen.actualizados)} actualizados.`,
    icon: 'i-lucide-circle-check',
    color: 'success',
  });
  alCambiar();
}
/** @param {any} resultado */
function alCambiarPrecios(resultado) {
  panelPrecios.value = false;
  toast.add({
    title: `Precios actualizados en ${formatearCantidad(resultado.cambiados)} ${resultado.cambiados === 1 ? 'producto' : 'productos'}`,
    description: 'El cambio quedó en la auditoría.',
    icon: 'i-lucide-circle-check',
    color: 'success',
  });
  alCambiar();
}

async function descargarExcel() {
  descargando.value = true;
  try {
    guardarArchivo(await useApi().descargar('/productos/exportar'), nombreDelExcel());
  } catch (fallo) {
    avisarError(fallo);
  } finally {
    descargando.value = false;
  }
}

const masAcciones = computed(() => [
  [
    {
      label: 'Importar desde Excel',
      icon: 'i-lucide-file-up',
      onSelect: () => (panelImportar.value = true),
    },
    { label: 'Descargar en Excel', icon: 'i-lucide-file-down', onSelect: descargarExcel },
    {
      label: 'Cambiar precios',
      icon: 'i-lucide-percent',
      onSelect: () => (panelPrecios.value = true),
    },
  ],
  [
    {
      label: 'Nueva categoría',
      icon: 'i-lucide-folder-plus',
      onSelect: () => editarCategoria(null),
    },
    ...(categoriaFiltrada.value
      ? [
          {
            label: `Editar «${categoriaFiltrada.value.nombre}»`,
            icon: 'i-lucide-folder-pen',
            onSelect: () => editarCategoria(categoriaFiltrada.value),
          },
        ]
      : []),
  ],
]);

const sinProductos = computed(
  () => catalogo.estadoCarga === 'listo' && catalogo.total === 0 && !catalogo.hayFiltros,
);
</script>

<template>
  <div class="space-y-5">
    <!-- Búsqueda y filtros. -->
    <div class="grid gap-3 lg:grid-cols-[minmax(0,1fr)_14rem_12rem]">
      <UInput
        v-model="texto"
        size="lg"
        icon="i-lucide-search"
        class="w-full"
        placeholder="Buscar por nombre, marca, código o PLU"
        aria-label="Buscar productos"
        autocomplete="off"
        :loading="catalogo.buscando && catalogo.estadoCarga === 'listo'"
        @keydown.enter="texto !== catalogo.filtros.texto && catalogo.filtrar({ texto })"
      >
        <template v-if="texto" #trailing>
          <UButton
            color="neutral"
            variant="link"
            size="sm"
            icon="i-lucide-x"
            aria-label="Borrar la búsqueda"
            @click="texto = ''"
          />
        </template>
      </UInput>
      <div class="grid grid-cols-2 gap-3 lg:contents">
        <USelect
          :model-value="catalogo.filtros.categoriaId || TODAS"
          :items="opcionesCategoria"
          size="lg"
          class="w-full"
          aria-label="Categoría"
          @update:model-value="
            (valor) => catalogo.filtrar({ categoriaId: valor === TODAS ? '' : String(valor) })
          "
        />
        <USelect
          :model-value="catalogo.filtros.estado"
          :items="ESTADOS_DEL_FILTRO"
          size="lg"
          class="w-full"
          aria-label="Estado"
          @update:model-value="
            (estado) => catalogo.filtrar({ estado: /** @type {any} */ (estado) })
          "
        />
      </div>
    </div>

    <!-- Cuántos hay y las acciones. -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="text-muted" aria-live="polite">
        <template v-if="catalogo.estadoCarga === 'listo'">
          {{ formatearCantidad(catalogo.total) }}
          {{ catalogo.total === 1 ? 'producto' : 'productos' }}
        </template>
      </p>
      <div class="flex gap-2">
        <UDropdownMenu :items="masAcciones" :content="{ align: 'end' }">
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-ellipsis"
            :label="pantallaGrande ? 'Más acciones' : undefined"
            aria-label="Más acciones"
            :loading="descargando"
          />
        </UDropdownMenu>
        <UButton icon="i-lucide-plus" label="Nuevo producto" @click="editarProducto(null)" />
      </div>
    </div>

    <!-- Estados de la lista. -->
    <div
      v-if="catalogo.estadoCarga === 'cargando' || catalogo.estadoCarga === 'sin_cargar'"
      class="space-y-2"
    >
      <USkeleton v-for="n in 6" :key="n" class="h-16 rounded-xl" />
    </div>
    <UEmpty
      v-else-if="catalogo.estadoCarga === 'error'"
      icon="i-lucide-wifi-off"
      title="No pudimos cargar los productos"
      :description="catalogo.errorCarga"
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: catalogo.cargar }]"
    />
    <UEmpty
      v-else-if="sinProductos"
      icon="i-lucide-shopping-basket"
      title="Aún no hay productos"
      description="Súbelos todos de una vez desde un Excel, o créalos uno a uno."
      :actions="[
        {
          label: 'Importar desde Excel',
          icon: 'i-lucide-file-up',
          onClick: () => (panelImportar = true),
        },
        {
          label: 'Nuevo producto',
          icon: 'i-lucide-plus',
          color: 'neutral',
          variant: 'outline',
          onClick: () => editarProducto(null),
        },
      ]"
    />
    <template v-else>
      <UAlert
        v-if="catalogo.errorCarga"
        color="warning"
        variant="subtle"
        icon="i-lucide-wifi-off"
        :title="catalogo.errorCarga"
        :actions="[{ label: 'Reintentar', onClick: catalogo.buscar }]"
      />
      <UEmpty
        v-if="!catalogo.productos.length"
        variant="naked"
        icon="i-lucide-search-x"
        title="Ningún producto coincide"
        description="Prueba con otra palabra, el código completo o quita los filtros."
      />
      <ul v-else class="space-y-2" :class="catalogo.buscando && 'opacity-70 transition-opacity'">
        <FilaProductoSupermercado
          v-for="producto in catalogo.productos"
          :key="producto.id"
          :producto="producto"
          :categoria="nombreDeCategoria.get(producto.categoriaId)"
          @editar="editarProducto(producto)"
          @alternar="alternarActivo(producto)"
        />
      </ul>
      <div v-if="catalogo.paginas > 1" class="flex justify-center">
        <UPagination
          :page="catalogo.pagina"
          :total="catalogo.total"
          :items-per-page="PRODUCTOS_POR_PAGINA"
          :sibling-count="pantallaGrande ? 2 : 0"
          show-edges
          @update:page="catalogo.irAPagina"
        />
      </div>
    </template>

    <USlideover
      v-model:open="panelProducto"
      :side="pantallaGrande ? 'right' : 'bottom'"
      :title="productoEditado ? 'Editar producto' : 'Nuevo producto'"
    >
      <template #body>
        <FormularioProducto
          :key="productoEditado?.id ?? 'nuevo'"
          :producto="productoEditado"
          :categorias="catalogo.categorias"
          :categoria-inicial="catalogo.filtros.categoriaId || catalogo.categorias[0]?.id"
          @guardado="alGuardarProducto"
          @cancelar="panelProducto = false"
        />
      </template>
    </USlideover>

    <UModal
      v-model:open="panelCategoria"
      :title="categoriaEditada ? 'Editar categoría' : 'Nueva categoría'"
    >
      <template #body>
        <FormularioCategoria
          :key="categoriaEditada?.id ?? 'nueva'"
          :categoria="categoriaEditada"
          :orden-nuevo="catalogo.categorias.length"
          @guardado="alGuardarCategoria"
          @eliminado="alGuardarCategoria"
          @cancelar="panelCategoria = false"
        />
      </template>
    </UModal>

    <UModal
      v-model:open="panelImportar"
      title="Importar productos desde Excel"
      :ui="{ content: 'sm:max-w-2xl' }"
    >
      <template #body>
        <ImportarProductos @importado="alImportar" @cancelar="panelImportar = false" />
      </template>
    </UModal>

    <UModal v-model:open="panelPrecios" title="Cambiar precios" :ui="{ content: 'sm:max-w-xl' }">
      <template #body>
        <CambiarPreciosEnBloque
          :categorias="catalogo.categorias"
          :categoria-inicial="catalogo.filtros.categoriaId"
          @aplicado="alCambiarPrecios"
          @cancelar="panelPrecios = false"
        />
      </template>
    </UModal>
  </div>
</template>
