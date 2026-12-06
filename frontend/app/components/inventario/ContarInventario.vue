<!--
  Contar el inventario (la gerencia; en SuperZenda también el supervisor).
  En un restaurante es una lista de los productos que controlan inventario donde se escribe
  cuántos hay (ListaParaContar): casi nunca tienen códigos de barras.
  En SuperZenda se recorre una góndola o la bodega y se escanea lo que hay:
  - Con la pistola, la cámara del celular o escribiendo el código (ver useEscaneoDeProductos).
    Escanear otra vez un producto le suma uno; "12*" antes del código suma 12 de una vez; lo que
    se pesa se escribe. Lo contado se corrige a mano en la línea. F2 busca por nombre.
  - Es a ciegas: no se ve lo que dice el sistema mientras se cuenta.
  - Solo se ajustan los productos contados: lo que no se escaneó queda como estaba.
  Al enviarlo, las existencias quedan como se contaron y se ven las diferencias (también quedan
  en el kardex y en la auditoría). Lo contado queda guardado en el equipo hasta enviarlo.
-->
<script setup>
const sonidos = useSonidos();
const sesion = useSesionStore();
const enRestaurante = computed(() => sesion.tipoNegocio !== 'supermercado');
const { conteo, agregar, cambiarContado, quitar, vaciar } = useConteoEnCurso();

/**
 * Restaurante: lo escrito en la lista. Vacío lo saca del conteo (no se ajusta).
 * @param {import('~/utils/inventario.js').ProductoDeInventario} producto
 * @param {string} contado
 */
function alEscribir(producto, contado) {
  if (!contado.trim()) return quitar(producto.id);
  if (!lineas.value.some((linea) => linea.productoId === producto.id)) {
    agregar({ ...producto, controlaStock: true });
  }
  cambiarContado(producto.id, contado);
}

const campoEscaneo = useTemplateRef('campoEscaneo');
const enfocar = () => campoEscaneo.value?.enfocar();

// ── Contar ──
const lineas = computed(() => conteo.value.lineas);
const { aviso, cantidadPendiente, alEscanear, agregarProducto, limpiar } = useEscaneoDeProductos({
  agregar,
  textoAlAgregar: (producto) => {
    const linea = lineas.value.find((una) => una.productoId === producto.id);
    return linea?.contado
      ? `${producto.nombre}: ${formatearExistencias(normalizarNumero(linea.contado), linea.unidad)}`
      : `${producto.nombre}: escribe cuánto hay`;
  },
});
const buscarAbierto = ref(false);
defineShortcuts({
  f2: { usingInput: true, handler: () => (buscarAbierto.value = !enRestaurante.value) },
});
watch(buscarAbierto, (abierto) => !abierto && enfocar());

const listo = computed(() => conteoListo(lineas.value));

// ── Enviar ──
const confirmando = ref(false);
const enviando = ref(false);
const error = ref('');
const resultado = ref(/** @type {any} */ (null));

async function enviar() {
  enviando.value = true;
  error.value = '';
  const nota = conteo.value.nota.trim();
  try {
    resultado.value = await useApi().post(
      '/inventario/conteos',
      { items: itemsDelConteoParaApi(lineas.value), ...(nota ? { nota } : {}) },
      // Repetirlo no ajusta dos veces: la segunda vez ya no hay diferencias.
      { reintentar: true },
    );
    confirmando.value = false;
    vaciar();
  } catch (fallo) {
    // Si un producto dejó de controlar inventario, el API dice cuáles.
    error.value =
      fallo instanceof ErrorApi
        ? fallo.codigo === 'PRODUCTO_SIN_INVENTARIO' && fallo.mensajeTecnico
          ? `${fallo.mensajeTecnico}. Quítalos del conteo.`
          : fallo.message
        : MENSAJE_ERROR_GENERICO;
    sonidos.error();
  } finally {
    enviando.value = false;
  }
}

function otro() {
  resultado.value = null;
  limpiar();
  nextTick(enfocar);
}

const vaciando = ref(false);
function empezarDeNuevo() {
  vaciar();
  vaciando.value = false;
  limpiar();
  enfocar();
}
</script>

<template>
  <ResultadoDelConteo v-if="resultado" :resultado="resultado" @otro="otro" />

  <div v-else class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
    <section v-if="enRestaurante" class="min-w-0" aria-label="Productos para contar">
      <ListaParaContar :lineas="lineas" @cambiar="alEscribir" />
    </section>

    <section v-else class="min-w-0 space-y-4" aria-label="Productos contados">
      <div class="flex items-start gap-2">
        <CampoDeEscaneo
          ref="campoEscaneo"
          class="min-w-0 flex-1"
          :cantidad-pendiente="cantidadPendiente"
          :aviso="aviso"
          :bloqueado="enviando"
          @escaneado="alEscanear"
        />
        <UButton
          size="xl"
          color="neutral"
          variant="outline"
          icon="i-lucide-search"
          class="h-14"
          aria-label="Buscar por nombre (F2)"
          @click="buscarAbierto = true"
        >
          <span class="hidden sm:inline">Buscar</span>
          <UKbd value="F2" class="ms-1 hidden lg:inline-flex" />
        </UButton>
        <EscanerConCamara :aviso="aviso" @leido="alEscanear" />
      </div>

      <UEmpty
        v-if="!lineas.length"
        icon="i-lucide-clipboard-list"
        title="Escanea lo que hay en la góndola"
        description="Cada vez que escaneas un producto suma uno. «12*» antes del código suma 12. Solo se ajusta lo que cuentes."
        class="rounded-xl ring-1 ring-default"
      />
      <div v-else class="overflow-hidden rounded-xl bg-default ring-1 ring-default">
        <TransitionGroup tag="ul" name="linea" class="divide-y divide-default">
          <LineaDeConteo
            v-for="linea in lineas"
            :key="linea.productoId"
            :linea="linea"
            @cambiar="(contado) => cambiarContado(linea.productoId, contado)"
            @quitar="quitar(linea.productoId)"
          />
        </TransitionGroup>
      </div>
    </section>

    <aside
      class="space-y-4 rounded-xl bg-default p-5 ring-1 ring-default lg:sticky lg:top-22"
      aria-label="Terminar el conteo"
    >
      <div class="flex items-baseline justify-between gap-3">
        <span class="text-muted">Productos contados</span>
        <span class="cifra text-3xl font-bold text-highlighted">{{ lineas.length }}</span>
      </div>
      <UFormField label="Qué se contó" hint="Opcional">
        <UInput
          v-model="conteo.nota"
          size="lg"
          class="w-full"
          maxlength="300"
          :placeholder="enRestaurante ? 'Ej.: Cierre del sábado' : 'Ej.: Góndola de aseo'"
        />
      </UFormField>
      <UButton
        block
        size="xl"
        icon="i-lucide-clipboard-check"
        label="Terminar conteo"
        :disabled="!listo"
        @click="confirmando = true"
      />
      <p v-if="lineas.length && !listo" class="text-center text-sm text-muted">
        Escribe cuánto hay en las líneas marcadas
      </p>
      <p v-else-if="enRestaurante" class="text-center text-sm text-muted">
        Lo que dejes vacío no se cuenta ni cambia.
      </p>

      <div v-if="lineas.length" class="text-center">
        <UButton
          v-if="!vaciando"
          color="neutral"
          variant="link"
          size="sm"
          label="Empezar de nuevo"
          @click="vaciando = true"
        />
        <span v-else class="inline-flex flex-wrap items-center justify-center gap-2 text-sm">
          ¿Borrar lo contado?
          <UButton
            color="error"
            variant="soft"
            size="sm"
            label="Sí, borrar"
            @click="empezarDeNuevo"
          />
          <UButton color="neutral" variant="ghost" size="sm" label="No" @click="vaciando = false" />
        </span>
      </div>
    </aside>

    <BuscarProducto
      v-if="!enRestaurante"
      v-model:abierto="buscarAbierto"
      @elegir="(producto) => agregarProducto(producto)"
    />

    <UModal
      v-model:open="confirmando"
      title="¿Terminar el conteo?"
      :description="`Las existencias de ${lineas.length} ${lineas.length === 1 ? 'producto quedan' : 'productos quedan'} como las contaste. Lo que no contaste no cambia.`"
      :dismissible="!enviando"
    >
      <template #body>
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="error"
          role="alert"
        />
        <p v-else class="text-sm text-muted">
          Las diferencias se ajustan solas y quedan en el kardex de cada producto y en la auditoría.
        </p>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            label="Seguir contando"
            :disabled="enviando"
            @click="confirmando = false"
          />
          <UButton
            icon="i-lucide-clipboard-check"
            label="Ajustar existencias"
            :loading="enviando"
            @click="enviar"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>

<style scoped>
.linea-enter-from {
  opacity: 0;
  transform: translateY(-6px);
}
.linea-enter-active {
  transition:
    opacity 200ms ease-out,
    transform 200ms ease-out;
}
.linea-move {
  transition: transform 250ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
@media (prefers-reduced-motion: reduce) {
  .linea-enter-from {
    transform: none;
  }
  .linea-move {
    transition: none;
  }
}
</style>
