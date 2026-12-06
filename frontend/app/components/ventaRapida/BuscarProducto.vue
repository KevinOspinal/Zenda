<!--
  Buscar un producto por nombre en la caja rápida (F2): para lo que no trae código o cuyo
  código no se deja leer. Busca en el API mientras se escribe (sin importar tildes), solo
  entre los productos disponibles. ↑ ↓ eligen y Enter lo agrega.
  También elige el producto de una promoción (en SuperZenda y en un restaurante).
-->
<script setup>
const abierto = defineModel('abierto', { type: Boolean, default: false });

defineProps({
  /** El ejemplo del campo de búsqueda; el de un supermercado si no se da. */
  placeholder: { type: String, default: 'Nombre o marca: arroz, leche alpina…' },
});

const emit = defineEmits({
  /** @param {any} _producto */
  elegir: (_producto) => true,
});

/** Resultados que se muestran: los primeros bastan para elegir; si no, se escribe más. */
const POR_PAGINA = 20;

const texto = ref('');
const resultados = ref(/** @type {any[]} */ ([]));
const elegido = ref(0);
/** sin_buscar · buscando · listo · error */
const estado = ref('sin_buscar');
let ultimaBusqueda = 0;

watch(abierto, (estaAbierto) => {
  if (!estaAbierto) return;
  texto.value = '';
  resultados.value = [];
  estado.value = 'sin_buscar';
});

const buscar = useDebounceFn(async () => {
  const numero = ++ultimaBusqueda;
  const buscado = texto.value.trim();
  if (buscado.length < 2) {
    resultados.value = [];
    estado.value = 'sin_buscar';
    return;
  }
  estado.value = 'buscando';
  try {
    const respuesta = await useApi().get('/productos/buscar', {
      texto: buscado,
      activo: 'true',
      porPagina: POR_PAGINA,
    });
    if (numero !== ultimaBusqueda) return;
    resultados.value = respuesta.productos;
    elegido.value = 0;
    estado.value = 'listo';
  } catch {
    if (numero === ultimaBusqueda) estado.value = 'error';
  }
}, 200);
watch(texto, buscar);

/** @param {KeyboardEvent} evento */
function alOprimir(evento) {
  if (!resultados.value.length) return;
  if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
    evento.preventDefault();
    const paso = evento.key === 'ArrowDown' ? 1 : -1;
    elegido.value = (elegido.value + paso + resultados.value.length) % resultados.value.length;
  }
  if (evento.key === 'Enter') {
    evento.preventDefault();
    elegir(resultados.value[elegido.value]);
  }
}

/** @param {any} producto */
function elegir(producto) {
  if (!producto) return;
  abierto.value = false;
  emit('elegir', producto);
}
</script>

<template>
  <UModal v-model:open="abierto" title="Buscar producto" :ui="{ content: 'sm:max-w-xl' }">
    <template #body>
      <div class="space-y-3">
        <UInput
          v-model="texto"
          autofocus
          size="xl"
          icon="i-lucide-search"
          :placeholder="placeholder"
          aria-label="Buscar producto por nombre"
          autocomplete="off"
          class="w-full"
          :loading="estado === 'buscando'"
          @keydown="alOprimir"
        />

        <p v-if="estado === 'sin_buscar'" class="py-6 text-center text-sm text-muted">
          Escribe al menos 2 letras.
        </p>
        <p v-else-if="estado === 'error'" class="py-6 text-center text-sm text-error">
          No pudimos buscar. Revisa la conexión e intenta de nuevo.
        </p>
        <p
          v-else-if="estado === 'listo' && !resultados.length"
          class="py-6 text-center text-sm text-muted"
        >
          No hay productos disponibles con «{{ texto.trim() }}».
        </p>
        <ul
          v-else
          class="max-h-96 space-y-1 overflow-y-auto"
          role="listbox"
          aria-label="Resultados"
        >
          <li
            v-for="(producto, indice) in resultados"
            :key="producto.id"
            role="option"
            :aria-selected="indice === elegido"
          >
            <button
              type="button"
              class="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors"
              :class="
                indice === elegido ? 'bg-primary/10 ring-1 ring-primary' : 'hover:bg-elevated'
              "
              @click="elegir(producto)"
              @mouseenter="elegido = indice"
            >
              <span class="min-w-0">
                <span class="block truncate font-semibold text-highlighted">{{
                  producto.nombre
                }}</span>
                <span v-if="producto.marca" class="block truncate text-sm text-muted">
                  {{ producto.marca }}
                </span>
              </span>
              <span class="cifra shrink-0 font-semibold text-highlighted">
                {{ precioConUnidad(formatearPesos(producto.precio), producto.unidad) }}
              </span>
            </button>
          </li>
        </ul>
      </div>
    </template>
  </UModal>
</template>
