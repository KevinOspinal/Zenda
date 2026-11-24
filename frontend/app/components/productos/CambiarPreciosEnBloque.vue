<!--
  Cambiar el precio de muchos productos a la vez (todos o los de una categoría): subir o bajar
  un porcentaje o un valor en pesos, redondeando a 50, 100, 500 o 1.000 pesos. Primero se
  revisa cómo quedan (lo calcula el API sin guardar) y luego se aplica. Queda en la auditoría.
-->
<script setup>
const props = defineProps({
  categorias: {
    type: /** @type {import('vue').PropType<{ id: string, nombre: string }[]>} */ (Array),
    required: true,
  },
  /** Categoría propuesta (la del filtro del catálogo). */
  categoriaInicial: { type: String, default: '' },
});

const emit = defineEmits({
  /** @param {any} _resultado Lo que respondió el API al aplicar. */
  aplicado: (_resultado) => true,
  cancelar: () => true,
});

const datos = reactive({
  alcance: props.categoriaInicial ? 'categoria' : 'todos',
  categoriaId: props.categoriaInicial || props.categorias[0]?.id || '',
  forma: /** @type {'porcentaje' | 'valor'} */ ('porcentaje'),
  sentido: 'subir',
  porcentaje: '',
  valor: '',
  redondeo: 50,
});
const revision = ref(/** @type {any} */ (null));
const error = ref('');
const aplicando = ref(false);

const opcionesAlcance = [
  { value: 'todos', label: 'Todos los productos' },
  { value: 'categoria', label: 'Una categoría' },
];
const opcionesForma = [
  { value: 'porcentaje', label: 'Porcentaje' },
  { value: 'valor', label: 'Valor en pesos' },
];
const opcionesSentido = [
  { value: 'subir', label: 'Subir', icon: 'i-lucide-trending-up' },
  { value: 'bajar', label: 'Bajar', icon: 'i-lucide-trending-down' },
];
const opcionesCategoria = computed(() =>
  props.categorias.map((categoria) => ({ value: categoria.id, label: categoria.nombre })),
);

/** Lo escrito como número del API ("10", "500") o vacío si no es válido. */
const cambio = computed(() => {
  const texto = (datos.forma === 'porcentaje' ? datos.porcentaje : datos.valor)
    .trim()
    .replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(texto) || aDecimal(texto).isZero()) return '';
  return datos.sentido === 'bajar' ? `-${texto}` : texto;
});
const porcentajeFueraDeRango = computed(
  () =>
    datos.forma === 'porcentaje' &&
    cambio.value !== '' &&
    (aDecimal(cambio.value).lessThan(-90) || aDecimal(cambio.value).greaterThan(500)),
);
const listo = computed(
  () =>
    cambio.value !== '' &&
    !porcentajeFueraDeRango.value &&
    (datos.alcance === 'todos' || Boolean(datos.categoriaId)),
);

// Cualquier cambio en los datos invalida la revisión anterior.
watch(datos, () => {
  revision.value = null;
  error.value = '';
});

/** @param {boolean} aplicar */
function enviar(aplicar) {
  return useApi().post('/productos/precios-en-bloque', {
    ...(datos.alcance === 'categoria' ? { categoriaId: datos.categoriaId } : {}),
    forma: datos.forma,
    cambio: cambio.value,
    redondeo: datos.redondeo,
    aplicar,
  });
}

async function revisar() {
  error.value = '';
  try {
    revision.value = await enviar(false);
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  }
}

async function aplicar() {
  error.value = '';
  aplicando.value = true;
  try {
    emit('aplicado', await enviar(true));
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  } finally {
    aplicando.value = false;
  }
}
</script>

<template>
  <div class="space-y-4">
    <UFormField label="A qué productos" name="alcance">
      <URadioGroup v-model="datos.alcance" :items="opcionesAlcance" orientation="horizontal" />
    </UFormField>
    <UFormField v-if="datos.alcance === 'categoria'" label="Categoría" name="categoriaId">
      <USelect v-model="datos.categoriaId" :items="opcionesCategoria" size="lg" class="w-full" />
    </UFormField>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField label="Cómo" name="forma">
        <URadioGroup v-model="datos.forma" :items="opcionesForma" />
      </UFormField>
      <UFormField label="Subir o bajar" name="sentido">
        <URadioGroup v-model="datos.sentido" :items="opcionesSentido" />
      </UFormField>
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField
        v-if="datos.forma === 'porcentaje'"
        label="Porcentaje"
        name="porcentaje"
        :error="
          porcentajeFueraDeRango ? 'Entre 0 y 90 % para bajar, hasta 500 % para subir' : undefined
        "
      >
        <UInput
          v-model="datos.porcentaje"
          size="lg"
          class="w-full"
          inputmode="decimal"
          autocomplete="off"
          placeholder="5"
          :ui="{ base: 'cifra text-lg font-semibold' }"
        >
          <template #trailing><span class="font-semibold text-muted">%</span></template>
        </UInput>
      </UFormField>
      <UFormField v-else label="Valor" name="valor">
        <CampoDinero v-model="datos.valor" size="lg" etiqueta="Valor" />
      </UFormField>
      <UFormField
        label="Redondear"
        name="redondeo"
        help="El precio nuevo, al múltiplo más cercano."
      >
        <USelect v-model="datos.redondeo" :items="REDONDEOS" size="lg" class="w-full" />
      </UFormField>
    </div>

    <!-- La revisión: cuántos cambian y cómo quedan. -->
    <section v-if="revision" aria-live="polite" class="space-y-2">
      <p class="font-semibold text-highlighted">
        <template v-if="revision.cambiados">
          Cambian {{ formatearCantidad(revision.cambiados) }} de
          {{ formatearCantidad(revision.revisados) }} productos
        </template>
        <template v-else>Ningún precio cambia con este redondeo</template>
      </p>
      <ul
        v-if="revision.cambios.length"
        class="max-h-64 divide-y divide-default overflow-y-auto rounded-xl ring-1 ring-default"
      >
        <li
          v-for="producto in revision.cambios"
          :key="producto.id"
          class="flex items-center gap-3 px-3 py-2 text-sm"
        >
          <span class="min-w-0 flex-1 truncate">{{ producto.nombre }}</span>
          <span class="cifra shrink-0 text-muted line-through">
            {{ formatearPesos(producto.precioAnterior) }}
          </span>
          <UIcon name="i-lucide-arrow-right" class="size-4 shrink-0 text-muted" />
          <span class="cifra shrink-0 font-semibold text-highlighted">
            {{ formatearPesos(producto.precioNuevo) }}
          </span>
        </li>
      </ul>
      <p v-if="revision.cambiados > revision.cambios.length" class="text-sm text-muted">
        Y {{ formatearCantidad(revision.cambiados - revision.cambios.length) }} más.
      </p>
    </section>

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
        color="neutral"
        variant="ghost"
        size="lg"
        label="Cancelar"
        @click="emit('cancelar')"
      />
      <UButton
        v-if="!revision"
        size="lg"
        icon="i-lucide-eye"
        label="Revisar cambios"
        :disabled="!listo"
        loading-auto
        @click="revisar"
      />
      <UButton
        v-else
        size="lg"
        icon="i-lucide-check"
        :label="`Aplicar a ${formatearCantidad(revision.cambiados)} ${revision.cambiados === 1 ? 'producto' : 'productos'}`"
        :disabled="!revision.cambiados"
        :loading="aplicando"
        @click="aplicar"
      />
    </div>
  </div>
</template>
