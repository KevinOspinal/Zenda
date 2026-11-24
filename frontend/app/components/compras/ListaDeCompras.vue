<!--
  Las compras registradas, de la más reciente a la más antigua (máximo 200), con un filtro por
  estado de pago y otro por proveedor. Cada una lleva a su detalle.
-->
<script setup>
const proveedores = useProveedoresStore();

const ESTADOS = [
  { value: 'todas', label: 'Todas' },
  { value: 'por_pagar', label: 'Deben algo' },
  { value: 'pagadas', label: 'Pagadas' },
];
const estadoElegido = ref('todas');
// Reka no acepta un valor vacío en una opción: "todos" es sin filtro.
const proveedorId = ref('todos');

const compras = ref(/** @type {any[]} */ ([]));
/** cargando · listo · error */
const estado = ref('cargando');
let ultimaCarga = 0;

async function cargar() {
  const numero = ++ultimaCarga;
  if (estado.value !== 'listo') estado.value = 'cargando';
  /** @type {Record<string, string>} */
  const consulta = {};
  if (estadoElegido.value !== 'todas') {
    consulta.porPagar = String(estadoElegido.value === 'por_pagar');
  }
  if (proveedorId.value !== 'todos') consulta.proveedorId = proveedorId.value;
  try {
    const respuesta = await useApi().get('/compras', consulta);
    if (numero !== ultimaCarga) return;
    compras.value = respuesta;
    estado.value = 'listo';
  } catch {
    if (numero === ultimaCarga && estado.value !== 'listo') estado.value = 'error';
  }
}
watch([estadoElegido, proveedorId], cargar, { immediate: true });
onMounted(() => proveedores.cargar());

const opcionesProveedor = computed(() => [
  { value: 'todos', label: 'Todos los proveedores' },
  ...proveedores.lista.map((proveedor) => ({ value: proveedor.id, label: proveedor.nombre })),
]);
</script>

<template>
  <section class="space-y-4" aria-label="Compras registradas">
    <div class="flex flex-wrap gap-2">
      <USelect
        v-model="estadoElegido"
        :items="ESTADOS"
        size="lg"
        class="w-full sm:w-44"
        aria-label="Estado de pago"
      />
      <USelect
        v-model="proveedorId"
        :items="opcionesProveedor"
        size="lg"
        class="w-full sm:w-64"
        aria-label="Proveedor"
      />
    </div>

    <div v-if="estado === 'cargando'" class="space-y-2">
      <USkeleton v-for="n in 5" :key="n" class="h-16 rounded-xl" />
    </div>
    <UEmpty
      v-else-if="estado === 'error'"
      icon="i-lucide-wifi-off"
      title="No pudimos traer las compras"
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cargar }]"
    />
    <UEmpty
      v-else-if="!compras.length"
      icon="i-lucide-truck"
      :title="
        estadoElegido === 'todas' && proveedorId === 'todos'
          ? 'Todavía no hay compras'
          : 'Ninguna compra con ese filtro'
      "
      description="Cuando llegue mercancía, regístrala con su costo: suma las existencias y deja el costo al día."
      :actions="[{ label: 'Registrar compra', icon: 'i-lucide-truck', to: '/compras/nueva' }]"
    />
    <ul
      v-else
      class="divide-y divide-default overflow-hidden rounded-xl bg-default ring-1 ring-default"
    >
      <FilaDeCompra v-for="compra in compras" :key="compra.id" :compra="compra" />
    </ul>
    <p v-if="compras.length >= 200" class="text-center text-sm text-muted">
      Se ven las 200 compras más recientes. Filtra por proveedor para ver las anteriores.
    </p>
  </section>
</template>
