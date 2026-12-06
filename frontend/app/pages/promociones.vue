<!--
  Promociones (con el módulo; supervisor y gerencia):
  - En SuperZenda, la caja las aplica sola al escanear.
  - En un restaurante se aplican solas a la cuenta de cada pedido, y pueden ser de ciertos días
    y de una franja horaria (la hora feliz).
  Arriba, cuántas están vigentes. La lista se filtra por estado (vigente, programada, vencida o
  pausada) y se busca por nombre o producto. La gerencia las crea, las cambia, las pausa o las
  reanuda y las elimina; el supervisor (solo en SuperZenda) las ve para explicarle al cliente.
  Si a un producto le aplican varias, gana la que más le descuenta (no se suman).
-->
<script setup>
definePageMeta({ seccion: 'promociones' });

const sesion = useSesionStore();
const toast = useToast();
const pantallaGrande = useMediaQuery('(min-width: 1024px)');
const gestiona = computed(() => puede(sesion.rol, 'gestionarPromociones'));

const estado = ref(/** @type {'cargando' | 'error' | 'listo'} */ ('cargando'));
const error = ref('');
const promociones = ref(/** @type {any[]} */ ([]));

async function cargar() {
  estado.value = 'cargando';
  try {
    promociones.value = await useApi().get('/promociones');
    estado.value = 'listo';
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    estado.value = 'error';
  }
}
cargar();

const vigentes = computed(() => promociones.value.filter((p) => p.estado === 'vigente').length);
/**
 * En un restaurante una vigente puede no regir hoy (si es solo de los viernes): se dice
 * "vigentes" en vez de "rigen hoy".
 */
const textoVigentes = computed(() => {
  if (sesion.esRestaurante)
    return `${vigentes.value} ${vigentes.value === 1 ? 'vigente' : 'vigentes'}`;
  return `${vigentes.value} ${vigentes.value === 1 ? 'rige' : 'rigen'} hoy`;
});

// ── Filtrar y buscar ──
const filtro = ref('todas');
const filtros = computed(() => [
  { value: 'todas', label: `Todas (${promociones.value.length})` },
  ...Object.entries(ESTADOS_PROMOCION).map(([valor, apariencia]) => ({
    value: valor,
    label: `${apariencia.etiqueta}s (${promociones.value.filter((p) => p.estado === valor).length})`,
  })),
]);
const busqueda = ref('');
const visibles = computed(() => {
  const texto = sinTildes(busqueda.value.trim().toLowerCase());
  return promociones.value.filter(
    (promocion) =>
      (filtro.value === 'todas' || promocion.estado === filtro.value) &&
      (!texto ||
        sinTildes(`${promocion.nombre} ${promocion.producto.nombre}`.toLowerCase()).includes(
          texto,
        )),
  );
});

/** @param {string} texto */
function sinTildes(texto) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// ── Crear y cambiar ──
const editando = ref(/** @type {any} */ (null));
const formularioAbierto = ref(false);
/** @param {any} [promocion] */
function abrirFormulario(promocion = null) {
  editando.value = promocion;
  formularioAbierto.value = true;
}
function alGuardar() {
  formularioAbierto.value = false;
  cargar();
}

/**
 * Pausa o reanuda una promoción (PUT con todos sus datos y `activa` al revés).
 * @param {any} promocion
 */
async function pausarOReanudar(promocion) {
  const datos = promocionParaApi({
    ...formularioDePromocion(promocion),
    activa: !promocion.activa,
  });
  try {
    await useApi().put(`/promociones/${promocion.id}`, datos);
    toast.add({
      title: promocion.activa ? 'Promoción pausada' : 'Promoción reanudada',
      icon: promocion.activa ? 'i-lucide-pause' : 'i-lucide-play',
      color: 'success',
    });
    await cargar();
  } catch (fallo) {
    avisarError(fallo);
  }
}

// ── Eliminar ──
const porEliminar = ref(/** @type {any} */ (null));
const confirmarAbierto = computed({
  get: () => Boolean(porEliminar.value),
  set: (valor) => !valor && (porEliminar.value = null),
});
async function eliminar() {
  try {
    await useApi().delete(`/promociones/${porEliminar.value.id}`);
    toast.add({ title: 'Promoción eliminada', icon: 'i-lucide-trash-2', color: 'success' });
    porEliminar.value = null;
    await cargar();
  } catch (fallo) {
    avisarError(fallo);
  }
}

/** @param {unknown} fallo */
function avisarError(fallo) {
  toast.add({
    title: fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO,
    icon: 'i-lucide-circle-alert',
    color: 'error',
  });
}
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold text-highlighted">Promociones</h1>
        <p class="text-muted">
          {{
            sesion.esRestaurante
              ? 'Se aplican solas a la cuenta de cada pedido. Si hay varias, gana la mejor.'
              : 'La caja las aplica sola al escanear. Si hay varias, gana la mejor.'
          }}
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <!-- Las etiquetas de góndola de las promociones de hoy, listas para imprimir (SuperZenda). -->
        <UButton
          v-if="!sesion.esRestaurante"
          size="lg"
          color="neutral"
          variant="outline"
          icon="i-lucide-tags"
          label="Imprimir etiquetas"
          to="/etiquetas?con=promociones"
        />
        <UButton
          v-if="gestiona"
          size="lg"
          icon="i-lucide-plus"
          label="Nueva promoción"
          @click="abrirFormulario()"
        />
      </div>
    </div>

    <div v-if="estado === 'cargando'" class="space-y-3" aria-busy="true">
      <USkeleton class="h-10 w-72 rounded-lg" />
      <USkeleton v-for="n in 5" :key="n" class="h-20 rounded-xl" />
    </div>

    <UAlert
      v-else-if="estado === 'error'"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="error"
      :actions="[{ label: 'Reintentar', color: 'neutral', variant: 'outline', onClick: cargar }]"
    />

    <UEmpty
      v-else-if="!promociones.length"
      icon="i-lucide-tag"
      title="Aún no hay promociones"
      :description="
        gestiona
          ? sesion.esRestaurante
            ? 'Crea la primera: un descuento, un 2x1 o una hora feliz.'
            : 'Crea la primera: un descuento, un lleve 3 pague 2 o un precio por cantidad.'
          : 'La gerencia las crea; aquí aparecen las que la caja aplica.'
      "
      :actions="
        gestiona
          ? [{ label: 'Nueva promoción', icon: 'i-lucide-plus', onClick: () => abrirFormulario() }]
          : []
      "
      class="rounded-xl ring-1 ring-default"
    />

    <template v-else>
      <p class="flex items-center gap-2 text-sm text-muted">
        <UIcon name="i-lucide-circle-check" class="size-4 text-success" />
        {{ textoVigentes }}
      </p>
      <div class="flex flex-col gap-3 lg:flex-row lg:items-center">
        <!-- En el celular no caben las pestañas: el filtro va en una lista. -->
        <UTabs v-if="pantallaGrande" v-model="filtro" :items="filtros" :content="false" />
        <USelect
          v-else
          v-model="filtro"
          :items="filtros"
          size="lg"
          class="w-full"
          aria-label="Filtrar por estado"
        />
        <UInput
          v-model="busqueda"
          icon="i-lucide-search"
          size="lg"
          class="w-full lg:max-w-xs"
          placeholder="Nombre o producto"
          aria-label="Buscar promoción"
        />
      </div>

      <ul
        v-if="visibles.length"
        class="divide-y divide-default overflow-hidden rounded-xl bg-default ring-1 ring-default"
      >
        <li v-for="promocion in visibles" :key="promocion.id">
          <FilaPromocion
            :promocion="promocion"
            :gestiona="gestiona"
            @editar="abrirFormulario(promocion)"
            @pausar="pausarOReanudar(promocion)"
            @eliminar="porEliminar = promocion"
          />
        </li>
      </ul>
      <p v-else class="py-6 text-center text-muted">Ninguna coincide.</p>
    </template>

    <USlideover
      v-model:open="formularioAbierto"
      :side="pantallaGrande ? 'right' : 'bottom'"
      :title="editando ? 'Cambiar promoción' : 'Nueva promoción'"
      :description="
        sesion.esRestaurante
          ? 'Se aplica sola a la cuenta en sus fechas, días y horas.'
          : 'La caja la aplica sola en sus fechas.'
      "
      :ui="{ content: pantallaGrande ? 'max-w-lg' : 'max-h-[92dvh]' }"
    >
      <template #body>
        <FormularioPromocion
          :key="editando?.id ?? 'nueva'"
          :promocion="editando"
          @guardada="alGuardar"
        />
      </template>
    </USlideover>

    <UModal
      v-model:open="confirmarAbierto"
      title="¿Eliminar la promoción?"
      :description="`«${porEliminar?.nombre ?? ''}» deja de aplicarse. Las ventas que ya la tuvieron no cambian.`"
    >
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="ghost" label="Cancelar" @click="porEliminar = null" />
          <UButton
            color="error"
            icon="i-lucide-trash-2"
            label="Eliminar"
            loading-auto
            @click="eliminar"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
