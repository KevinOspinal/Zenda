<!--
  Etiquetas de góndola (SuperZenda, supervisor y gerencia; vienen con el módulo de promociones).
  - Se arma la lista: buscando productos, con todos los que tienen promoción hoy o con una
    categoría completa. Cada producto con cuántas copias.
  - A la derecha, la vista previa de la primera hoja, tal como sale en el papel.
  - Imprimir saca las hojas carta (21 etiquetas por hoja) con el diálogo del navegador.
  La promoción y el precio son los de hoy: si cambian, se vuelven a imprimir.
  Con ?con=promociones (el botón de la página Promociones) llega con las de promoción.
-->
<script setup>
definePageMeta({ seccion: 'etiquetas' });

const ruta = useRoute();
const toast = useToast();
const { imprimir } = useImpresion();
const pantallaGrande = useMediaQuery('(min-width: 1024px)');

/** @typedef {{ id: string, nombre: string, marca?: string | null, precio: string,
 *   unidad?: string | null, codigos?: string[], plu?: string | null }} ProductoDeEtiqueta */

const lista = ref(/** @type {{ producto: ProductoDeEtiqueta, copias: number }[]} */ ([]));
const conCodigo = ref(true);
const cargando = ref('');

// ── Las promociones de hoy y las categorías ──
const promocionesDeHoy = ref(/** @type {import('~/utils/promociones.js').PromocionDeHoy[]} */ ([]));
const categorias = ref(/** @type {{ id: string, nombre: string }[]} */ ([]));
const listo = Promise.all([
  useApi()
    .get('/promociones/hoy')
    .then((promociones) => (promocionesDeHoy.value = promociones))
    .catch(() => {}),
  useApi()
    .get('/categorias')
    .then((todas) => (categorias.value = todas))
    .catch(() => {}),
]);

/**
 * La promoción que va en la etiqueta: si tiene varias, la de mayor descuento directo.
 * @param {string} productoId
 */
function promocionDe(productoId) {
  const suyas = promocionesDeHoy.value.filter((promocion) => promocion.productoId === productoId);
  return (
    suyas
      .filter((promocion) => promocion.tipo === 'descuento')
      .sort((a, b) => Number(b.porcentaje) - Number(a.porcentaje))[0] ??
    suyas[0] ??
    null
  );
}

const conDatos = computed(() =>
  lista.value.map((fila) => ({
    ...fila,
    datos: datosDeLaEtiqueta(fila.producto, promocionDe(fila.producto.id)),
  })),
);
const etiquetas = computed(() => etiquetasParaImprimir(conDatos.value));
// La etiqueta que se ve en grande: la que se tocó en la lista o, si no, la primera.
const elegida = ref(/** @type {string | null} */ (null));
const enGrande = computed(
  () => conDatos.value.find((fila) => fila.producto.id === elegida.value) ?? conDatos.value[0],
);
const hoy = fechaDeLaEtiqueta();
const hojas = computed(() => Math.ceil(etiquetas.value.length / ETIQUETAS_POR_HOJA));

// ── Armar la lista ──
/** @param {ProductoDeEtiqueta[]} productos */
function agregar(productos) {
  let nuevos = 0;
  for (const producto of productos) {
    const existente = lista.value.find((fila) => fila.producto.id === producto.id);
    if (existente) continue;
    lista.value.push({ producto, copias: 1 });
    nuevos += 1;
  }
  return nuevos;
}

const buscando = ref(false);
/** @param {ProductoDeEtiqueta} producto */
function alElegir(producto) {
  if (!agregar([producto])) {
    const fila = lista.value.find((actual) => actual.producto.id === producto.id);
    if (fila) fila.copias = Math.min(fila.copias + 1, MAXIMO_COPIAS);
  }
}

/** Todos los productos que tienen promoción hoy (se traen completos, con sus códigos). */
async function agregarPromociones() {
  cargando.value = 'promociones';
  try {
    await listo;
    const ids = [...new Set(promocionesDeHoy.value.map((promocion) => promocion.productoId))];
    if (!ids.length) {
      toast.add({
        title: 'Hoy no hay promociones vigentes',
        icon: 'i-lucide-tag',
        color: 'neutral',
      });
      return;
    }
    const productos = [];
    for (let inicio = 0; inicio < ids.length; inicio += 8) {
      const grupo = await Promise.all(
        ids.slice(inicio, inicio + 8).map((id) =>
          useApi()
            .get(`/productos/${id}`)
            .catch(() => null),
        ),
      );
      productos.push(...grupo.filter(Boolean));
    }
    avisarAgregados(agregar(productos));
  } finally {
    cargando.value = '';
  }
}

const categoriaElegida = ref(/** @type {string | undefined} */ (undefined));
/** Todos los productos activos de una categoría. */
async function agregarCategoria() {
  if (!categoriaElegida.value) return;
  cargando.value = 'categoria';
  try {
    const productos = await useApi().get(
      `/productos?categoriaId=${categoriaElegida.value}&activo=true`,
    );
    avisarAgregados(agregar(productos));
    categoriaElegida.value = undefined;
  } catch (fallo) {
    toast.add({
      title: fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO,
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
  } finally {
    cargando.value = '';
  }
}

/** @param {number} cuantos */
function avisarAgregados(cuantos) {
  toast.add({
    title: cuantos
      ? `${cuantos} ${cuantos === 1 ? 'producto agregado' : 'productos agregados'}`
      : 'Ya estaban todos en la lista',
    icon: 'i-lucide-tags',
    color: cuantos ? 'success' : 'neutral',
  });
}

if (ruta.query.con === 'promociones') agregarPromociones();

// ── Imprimir ──
function imprimirEtiquetas() {
  imprimir({ tipo: 'etiquetas', etiquetas: etiquetas.value, conCodigo: conCodigo.value });
}
</script>

<template>
  <div class="space-y-5">
    <div>
      <h1 class="text-2xl font-bold text-highlighted">Etiquetas</h1>
      <p class="text-muted">
        Etiquetas de góndola con el precio y la promoción de hoy. Salen 21 por hoja carta.
      </p>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <UButton size="lg" icon="i-lucide-search" label="Agregar producto" @click="buscando = true" />
      <UButton
        size="lg"
        color="neutral"
        variant="outline"
        icon="i-lucide-tag"
        label="Los que tienen promoción"
        :loading="cargando === 'promociones'"
        @click="agregarPromociones"
      />
      <div class="flex gap-2">
        <USelectMenu
          v-model="categoriaElegida"
          :items="categorias"
          value-key="id"
          label-key="nombre"
          size="lg"
          class="w-52"
          placeholder="Una categoría"
          aria-label="Agregar una categoría completa"
        />
        <UButton
          size="lg"
          color="neutral"
          variant="outline"
          icon="i-lucide-plus"
          aria-label="Agregar la categoría"
          :disabled="!categoriaElegida"
          :loading="cargando === 'categoria'"
          @click="agregarCategoria"
        />
      </div>
    </div>

    <UEmpty
      v-if="!lista.length"
      icon="i-lucide-tags"
      title="Arma la lista de etiquetas"
      description="Busca productos, agrega los que tienen promoción hoy o una categoría completa."
      class="rounded-xl ring-1 ring-default"
    />

    <div v-else class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto]">
      <section class="min-w-0 space-y-3" aria-label="Lista de etiquetas">
        <ul
          class="divide-y divide-default overflow-hidden rounded-xl bg-default ring-1 ring-default"
        >
          <li v-for="(fila, indice) in conDatos" :key="fila.producto.id">
            <FilaEtiqueta
              v-model:copias="lista[indice].copias"
              :datos="fila.datos"
              :activa="fila.producto.id === enGrande?.producto.id"
              @ver="elegida = fila.producto.id"
              @quitar="lista.splice(indice, 1)"
            />
          </li>
        </ul>
        <div
          class="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-default/95 p-3 ring-1 ring-default backdrop-blur"
        >
          <div class="text-sm text-muted">
            <p class="cifra font-semibold text-highlighted">
              {{ etiquetas.length }} {{ etiquetas.length === 1 ? 'etiqueta' : 'etiquetas' }} ·
              {{ hojas }} {{ hojas === 1 ? 'hoja' : 'hojas' }}
            </p>
            <USwitch v-model="conCodigo" label="Con código de barras" class="mt-1" />
          </div>
          <div class="flex gap-2">
            <UButton color="neutral" variant="ghost" size="lg" label="Vaciar" @click="lista = []" />
            <UButton
              size="lg"
              icon="i-lucide-printer"
              label="Imprimir"
              :disabled="!etiquetas.length"
              @click="imprimirEtiquetas"
            />
          </div>
        </div>
      </section>

      <section v-if="pantallaGrande && enGrande" aria-label="Vista previa" class="w-88 space-y-4">
        <div class="space-y-2">
          <p class="text-sm font-medium text-muted">Así queda la etiqueta</p>
          <div class="flex justify-center rounded-xl bg-elevated p-4 ring-1 ring-default">
            <!-- Al 125 % para leerla bien; en el papel mide 66 × 38 mm. -->
            <div class="h-[38mm] w-[66mm] shadow-md" :style="{ zoom: 1.25 }">
              <EtiquetaDeGondola :datos="enGrande.datos" :con-codigo="conCodigo" :fecha="hoy" />
            </div>
          </div>
        </div>
        <div class="space-y-2">
          <p class="text-sm font-medium text-muted">
            Hoja 1 de {{ hojas }} <span class="text-dimmed">· carta</span>
          </p>
          <div class="flex justify-center rounded-xl bg-elevated p-4 ring-1 ring-default">
            <div class="shadow-md" :style="{ zoom: 0.36 }">
              <HojaDeEtiquetas
                :etiquetas="etiquetas.slice(0, ETIQUETAS_POR_HOJA)"
                :con-codigo="conCodigo"
              />
            </div>
          </div>
        </div>
      </section>
    </div>

    <BuscarProducto v-model:abierto="buscando" @elegir="alElegir" />
  </div>
</template>
