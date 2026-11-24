<!--
  Lo que hará (o hizo) una importación de productos desde Excel: cuántos se crean, se
  actualizan, quedan igual o tienen errores; las categorías nuevas; las filas con errores y
  los primeros cambios. Lo entrega POST /productos/importar.
-->
<script setup>
const props = defineProps({
  /** Respuesta de POST /productos/importar. */
  resumen: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
});

const CIFRAS = [
  { clave: 'nuevos', etiqueta: 'Nuevos', icono: 'i-lucide-circle-plus', color: 'text-success' },
  {
    clave: 'actualizados',
    etiqueta: 'Se actualizan',
    icono: 'i-lucide-refresh-cw',
    color: 'text-info',
  },
  { clave: 'sinCambios', etiqueta: 'Sin cambios', icono: 'i-lucide-equal', color: 'text-muted' },
  {
    clave: 'conErrores',
    etiqueta: 'Con errores',
    icono: 'i-lucide-circle-alert',
    color: 'text-error',
  },
];

/** Cuántos errores no caben en la lista (el API envía los primeros 200). */
const erroresOcultos = computed(() => props.resumen.conErrores - props.resumen.errores.length);
</script>

<template>
  <div class="space-y-4">
    <dl class="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <div
        v-for="cifra in CIFRAS"
        :key="cifra.clave"
        class="rounded-xl bg-elevated/60 p-3 ring-1 ring-default"
      >
        <dt class="flex items-center gap-1.5 text-sm text-muted">
          <UIcon :name="cifra.icono" class="size-4" :class="cifra.color" />
          {{ cifra.etiqueta }}
        </dt>
        <dd class="cifra mt-1 text-2xl font-semibold text-highlighted">
          {{ formatearCantidad(resumen[cifra.clave]) }}
        </dd>
      </div>
    </dl>

    <UAlert
      v-if="resumen.categoriasNuevas.length"
      color="info"
      variant="subtle"
      icon="i-lucide-folder-plus"
      :title="`Se crean ${resumen.categoriasNuevas.length === 1 ? 'una categoría' : `${resumen.categoriasNuevas.length} categorías`}`"
      :description="resumen.categoriasNuevas.join(', ')"
    />
    <UAlert
      v-if="resumen.existenciasIgnoradas"
      color="neutral"
      variant="subtle"
      icon="i-lucide-package"
      title="Las existencias de los productos que ya estaban no cambian"
      description="Se cambian desde Inventario, para que cuadren con sus movimientos. Solo se cargan en los productos nuevos."
    />
    <p v-if="resumen.columnasIgnoradas.length" class="text-sm text-muted">
      Columnas que no se usan: {{ resumen.columnasIgnoradas.join(', ') }}.
    </p>

    <section v-if="resumen.errores.length" aria-labelledby="titulo-errores">
      <h3 id="titulo-errores" class="mb-2 font-semibold text-highlighted">
        Filas con errores (se saltan)
      </h3>
      <ul class="max-h-56 divide-y divide-default overflow-y-auto rounded-xl ring-1 ring-default">
        <li v-for="error in resumen.errores" :key="error.fila" class="flex gap-3 px-3 py-2 text-sm">
          <span class="cifra w-16 shrink-0 font-semibold text-error">Fila {{ error.fila }}</span>
          <span class="text-default">{{ error.mensaje }}</span>
        </li>
      </ul>
      <p v-if="erroresOcultos > 0" class="mt-2 text-sm text-muted">
        Y {{ formatearCantidad(erroresOcultos) }} filas más con errores.
      </p>
    </section>

    <details v-if="resumen.cambios.length" class="group rounded-xl ring-1 ring-default">
      <summary
        class="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 font-semibold text-highlighted"
      >
        Ver los productos
        <UIcon
          name="i-lucide-chevron-down"
          class="size-4 transition-transform group-open:rotate-180"
        />
      </summary>
      <ul class="max-h-56 divide-y divide-default overflow-y-auto border-t border-default">
        <li
          v-for="cambio in resumen.cambios"
          :key="cambio.fila"
          class="flex items-center gap-3 px-3 py-2 text-sm"
        >
          <UBadge
            :color="cambio.accion === 'nuevo' ? 'success' : 'info'"
            variant="subtle"
            size="sm"
            :label="cambio.accion === 'nuevo' ? 'Nuevo' : 'Cambia'"
            class="shrink-0"
          />
          <span class="min-w-0 flex-1 truncate">{{ cambio.nombre }}</span>
          <span v-if="cambio.campos.length" class="shrink-0 text-muted">
            {{ describirCamposImportados(cambio.campos) }}
          </span>
        </li>
      </ul>
    </details>
  </div>
</template>
