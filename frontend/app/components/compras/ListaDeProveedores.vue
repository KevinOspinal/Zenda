<!--
  Los proveedores del supermercado: a quién se le compra, su plazo, con quién se habla y lo que
  se le debe (lo vencido en rojo). Los activos van primero. «Nuevo proveedor» y tocar uno abren
  su formulario.
-->
<script setup>
const proveedores = useProveedoresStore();
const toast = useToast();

onMounted(() => proveedores.cargar());

/** Primero los activos; cada grupo en orden alfabético (como llegan del API). */
const ordenados = computed(() =>
  [...proveedores.lista].sort((a, b) => Number(b.activo) - Number(a.activo)),
);

const formularioAbierto = ref(false);
const editado = ref(/** @type {import('~/stores/proveedores.js').Proveedor | null} */ (null));
/** @param {import('~/stores/proveedores.js').Proveedor | null} proveedor */
function abrir(proveedor) {
  editado.value = proveedor;
  formularioAbierto.value = true;
}
/** @param {import('~/stores/proveedores.js').Proveedor} proveedor */
function alGuardar(proveedor) {
  formularioAbierto.value = false;
  toast.add({
    title: editado.value ? `${proveedor.nombre} actualizado` : `${proveedor.nombre} agregado`,
    icon: 'i-lucide-circle-check',
    color: 'success',
  });
}

/** @param {import('~/stores/proveedores.js').Proveedor} proveedor */
const plazo = (proveedor) =>
  proveedor.plazoDias === 0 ? 'De contado' : `${proveedor.plazoDias} días de crédito`;
</script>

<template>
  <section class="space-y-4" aria-label="Proveedores">
    <div class="flex justify-end">
      <UButton
        icon="i-lucide-plus"
        color="neutral"
        variant="outline"
        label="Nuevo proveedor"
        @click="abrir(null)"
      />
    </div>

    <div
      v-if="proveedores.estado === 'cargando' || proveedores.estado === 'sin_cargar'"
      class="space-y-2"
    >
      <USkeleton v-for="n in 4" :key="n" class="h-16 rounded-xl" />
    </div>
    <UEmpty
      v-else-if="proveedores.estado === 'error'"
      icon="i-lucide-wifi-off"
      title="No pudimos traer los proveedores"
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: proveedores.cargar }]"
    />
    <UEmpty
      v-else-if="!proveedores.lista.length"
      icon="i-lucide-building-2"
      title="Todavía no hay proveedores"
      description="Agrega a quién le compras la mercancía, con los días de crédito que te da."
      :actions="[{ label: 'Nuevo proveedor', icon: 'i-lucide-plus', onClick: () => abrir(null) }]"
    />
    <ul
      v-else
      class="divide-y divide-default overflow-hidden rounded-xl bg-default ring-1 ring-default"
    >
      <li v-for="proveedor in ordenados" :key="proveedor.id">
        <button
          type="button"
          class="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-elevated/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          :aria-label="`Editar ${proveedor.nombre}`"
          @click="abrir(proveedor)"
        >
          <span
            class="grid size-10 shrink-0 place-items-center rounded-lg"
            :class="proveedor.activo ? 'bg-primary/10 text-primary' : 'bg-elevated text-dimmed'"
          >
            <UIcon
              :name="proveedor.activo ? 'i-lucide-building-2' : 'i-lucide-archive'"
              class="size-5"
            />
          </span>
          <span class="min-w-0 flex-1">
            <span
              class="block truncate font-semibold"
              :class="proveedor.activo ? 'text-highlighted' : 'text-muted'"
            >
              {{ proveedor.nombre }}
            </span>
            <span class="block truncate text-sm text-muted">
              {{
                [
                  proveedor.activo ? plazo(proveedor) : 'Desactivado',
                  proveedor.contacto,
                  proveedor.telefono,
                ]
                  .filter(Boolean)
                  .join(' · ')
              }}
            </span>
          </span>
          <span class="cifra shrink-0 text-right">
            <template v-if="aDecimal(proveedor.porPagar).greaterThan(0)">
              <span class="block font-semibold text-highlighted">
                {{ formatearPesos(proveedor.porPagar) }}
              </span>
              <span
                class="block text-xs font-medium"
                :class="aDecimal(proveedor.vencido).greaterThan(0) ? 'text-error' : 'text-muted'"
              >
                {{
                  aDecimal(proveedor.vencido).greaterThan(0)
                    ? `${formatearPesos(proveedor.vencido)} vencido`
                    : `${proveedor.comprasPorPagar} por pagar`
                }}
              </span>
            </template>
            <span v-else class="text-sm text-muted">Al día</span>
          </span>
        </button>
      </li>
    </ul>

    <UModal
      v-model:open="formularioAbierto"
      :title="editado ? `Editar ${editado.nombre}` : 'Nuevo proveedor'"
      :ui="{ content: 'sm:max-w-xl' }"
    >
      <template #body>
        <FormularioProveedor
          :key="editado?.id ?? 'nuevo'"
          :proveedor="editado"
          @guardado="alGuardar"
          @cancelar="formularioAbierto = false"
        />
      </template>
    </UModal>
  </section>
</template>
