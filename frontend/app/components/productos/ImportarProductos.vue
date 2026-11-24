<!--
  Importar productos desde un Excel, en dos pasos con el mismo archivo:
  1. Se elige el archivo y el API lo revisa sin guardar nada (cuántos se crean, se actualizan
     y qué filas tienen errores).
  2. "Importar" guarda los cambios; las filas con errores se saltan.
  El Excel que se descarga del catálogo sirve de plantilla.
-->
<script setup>
const emit = defineEmits({
  /** @param {any} _resumen Lo que hizo la importación. */
  importado: (_resumen) => true,
  cancelar: () => true,
});

/** Importar miles de productos puede tardar más que una petición normal. */
const ESPERA_IMPORTACION_MS = 120_000;
/** Lo que acepta el API: 5 MB. */
const TAMANO_MAXIMO = 5 * 1024 * 1024;

// shallowRef: un ref normal envolvería el archivo en un Proxy, y el navegador no lo puede enviar.
const archivo = shallowRef(/** @type {File | null} */ (null));
const resumen = ref(/** @type {any} */ (null));
/** elegir · revisando · revisado · aplicando */
const paso = ref('elegir');
const error = ref('');
const descargando = ref(false);

/** Productos que se guardan al aplicar. */
const porGuardar = computed(() =>
  resumen.value ? resumen.value.nuevos + resumen.value.actualizados : 0,
);

/**
 * Envía el archivo al API para revisarlo o aplicarlo.
 * @param {'revisar' | 'aplicar'} modo
 */
function enviar(modo) {
  return useApi().enviarArchivo('/productos/importar', /** @type {File} */ (archivo.value), {
    consulta: { modo },
    esperaMs: ESPERA_IMPORTACION_MS,
  });
}

/** @param {Event} evento */
async function alElegir(evento) {
  const elegido = /** @type {HTMLInputElement} */ (evento.target).files?.[0];
  if (!elegido) return;
  error.value = '';
  if (!/\.xlsx$/i.test(elegido.name)) {
    error.value =
      'Elige un archivo de Excel (.xlsx). Si es .xls o .csv, guárdalo como "Libro de Excel".';
    return;
  }
  if (elegido.size > TAMANO_MAXIMO) {
    error.value = 'El archivo pesa más de 5 MB. Divídelo en varios archivos.';
    return;
  }
  archivo.value = elegido;
  paso.value = 'revisando';
  try {
    resumen.value = await enviar('revisar');
    paso.value = 'revisado';
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    paso.value = 'elegir';
  }
}

async function importar() {
  error.value = '';
  paso.value = 'aplicando';
  try {
    emit('importado', await enviar('aplicar'));
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    paso.value = 'revisado';
  }
}

function elegirOtro() {
  archivo.value = null;
  resumen.value = null;
  error.value = '';
  paso.value = 'elegir';
}

/** Descarga el catálogo actual: sirve de plantilla con las columnas correctas. */
async function descargarPlantilla() {
  descargando.value = true;
  try {
    guardarArchivo(await useApi().descargar('/productos/exportar'), nombreDelExcel());
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  } finally {
    descargando.value = false;
  }
}
</script>

<template>
  <div class="space-y-4">
    <!-- Paso 1: elegir el archivo. -->
    <template v-if="paso === 'elegir' || paso === 'revisando'">
      <label
        class="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-default p-6 text-center transition-colors hover:border-primary hover:bg-primary/5 focus-within:border-primary"
        :class="paso === 'revisando' && 'pointer-events-none opacity-70'"
      >
        <UIcon
          :name="paso === 'revisando' ? 'i-lucide-loader-circle' : 'i-lucide-file-spreadsheet'"
          class="size-10 text-primary"
          :class="paso === 'revisando' && 'animate-spin'"
        />
        <span class="font-semibold text-highlighted">
          {{ paso === 'revisando' ? 'Revisando el archivo…' : 'Elige el Excel con tus productos' }}
        </span>
        <span class="text-sm text-muted">Archivo .xlsx de hasta 5 MB y 10.000 productos.</span>
        <input
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          class="sr-only"
          aria-label="Archivo de Excel"
          :disabled="paso === 'revisando'"
          @change="alElegir"
        />
      </label>

      <div class="space-y-2 rounded-xl bg-elevated/60 p-4 text-sm text-muted">
        <p class="font-semibold text-highlighted">Cómo armar el archivo</p>
        <ul class="list-disc space-y-1 ps-5">
          <li>
            Los títulos van en la primera fila: <strong>Códigos de barras</strong>, PLU,
            <strong>Nombre</strong>, <strong>Categoría</strong>, Marca, Unidad, Costo,
            <strong>Precio</strong>, Controla inventario, Existencias, Mínimo y Activo.
          </li>
          <li>Para crear un producto bastan el nombre, la categoría y el precio.</li>
          <li>
            Si el producto ya existe (por su código, su PLU o su nombre), se actualiza: lo que dejes
            vacío no cambia.
          </li>
        </ul>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-file-down"
          label="Descargar mis productos como plantilla"
          :loading="descargando"
          class="mt-1"
          @click="descargarPlantilla"
        />
      </div>
    </template>

    <!-- Paso 2: revisar y aplicar. -->
    <template v-else>
      <p class="flex items-center gap-2 text-sm text-muted">
        <UIcon name="i-lucide-file-spreadsheet" class="size-4 shrink-0" />
        <span class="truncate">{{ archivo?.name }}</span>
        · {{ formatearCantidad(resumen.filas) }} filas
      </p>
      <ResumenImportacion :resumen="resumen" />
    </template>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="error"
      role="alert"
    />

    <div class="flex flex-wrap justify-end gap-2">
      <UButton
        v-if="paso === 'revisado' || paso === 'aplicando'"
        color="neutral"
        variant="ghost"
        size="lg"
        label="Elegir otro archivo"
        :disabled="paso === 'aplicando'"
        @click="elegirOtro"
      />
      <UButton
        v-else
        color="neutral"
        variant="ghost"
        size="lg"
        label="Cancelar"
        @click="emit('cancelar')"
      />
      <UButton
        v-if="paso === 'revisado' || paso === 'aplicando'"
        size="lg"
        icon="i-lucide-file-check"
        :label="
          porGuardar
            ? `Importar ${formatearCantidad(porGuardar)} ${porGuardar === 1 ? 'producto' : 'productos'}`
            : 'Nada para importar'
        "
        :disabled="!porGuardar"
        :loading="paso === 'aplicando'"
        @click="importar"
      />
    </div>
  </div>
</template>
