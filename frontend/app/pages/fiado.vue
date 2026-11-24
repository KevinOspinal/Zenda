<!--
  Fiado (SuperZenda, supervisor y gerencia): a quién se le fía y cuánto debe cada uno.
  - Arriba, lo que hay por cobrar en total y cuántos clientes deben.
  - La lista: primero los que más deben; se busca por nombre o documento y se puede ver solo a
    los que deben. Cada uno con lo que debe, su cupo, cuánto lo ha usado y su último abono.
  - Tocar un cliente abre su estado de cuenta (EstadoDeCuenta), donde la gerencia cambia el cupo.
  - «Dar cupo a un cliente» (gerencia) busca a cualquier cliente para empezar a fiarle.
  El abono se recibe en la caja (menú Efectivo), no aquí: así entra al cajón del turno.
-->
<script setup>
definePageMeta({ seccion: 'fiado' });

const sesion = useSesionStore();
const pantallaGrande = useMediaQuery('(min-width: 1024px)');
const puedeDarCupo = computed(() => puede(sesion.rol, 'cambiarCupoFiado'));

const estado = ref(/** @type {'cargando' | 'error' | 'listo'} */ ('cargando'));
const error = ref('');
const datos = ref(
  /** @type {{ porCobrar: string, conDeuda: number,
   *   clientes: import('~/utils/fiado.js').CuentaDeFiado[] }} */ ({
    porCobrar: '0',
    conDeuda: 0,
    clientes: [],
  }),
);

async function cargar() {
  if (estado.value !== 'listo') estado.value = 'cargando';
  try {
    datos.value = await useApi().get('/fiado');
    estado.value = 'listo';
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    estado.value = 'error';
  }
}
cargar();

// ── Buscar ──
const busqueda = ref('');
const soloConDeuda = ref(false);
const visibles = computed(() => {
  const texto = sinTildes(busqueda.value.trim().toLowerCase());
  const digitos = texto.replace(/\D/g, '');
  return datos.value.clientes.filter((cuenta) => {
    if (soloConDeuda.value && aDecimal(cuenta.saldoFiado).isZero()) return false;
    if (!texto) return true;
    return (
      sinTildes(cuenta.nombre.toLowerCase()).includes(texto) ||
      (digitos.length >= 3 && cuenta.numeroDocumento.includes(digitos))
    );
  });
});

/** @param {string} texto */
function sinTildes(texto) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// ── Estado de cuenta ──
const elegidoId = ref('');
const elegidoNombre = ref('');
const abierto = computed({
  get: () => Boolean(elegidoId.value),
  set: (valor) => !valor && (elegidoId.value = ''),
});
/** @param {{ id: string, nombre: string }} cliente */
function ver(cliente) {
  elegidoId.value = cliente.id;
  elegidoNombre.value = cliente.nombre;
}
// Al cambiar el cupo, la lista se recarga (el cliente puede entrar o salir de ella).
const alCambiar = () => cargar();

// ── Dar cupo a un cliente nuevo en el fiado ──
const dandoCupo = ref(false);
const nuevo = ref(/** @type {any} */ (null));
watch(nuevo, (cliente) => {
  if (!cliente) return;
  dandoCupo.value = false;
  ver(cliente);
  nuevo.value = null;
});
</script>

<template>
  <div class="space-y-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold text-highlighted">Fiado</h1>
        <p class="text-muted">Lo que deben los clientes. El abono se recibe en la caja.</p>
      </div>
      <UButton
        v-if="puedeDarCupo"
        icon="i-lucide-user-plus"
        size="lg"
        label="Dar cupo a un cliente"
        @click="dandoCupo = true"
      />
    </div>

    <div v-if="estado === 'cargando'" class="space-y-3" aria-busy="true">
      <div class="grid grid-cols-2 gap-3">
        <USkeleton class="h-24 rounded-xl" />
        <USkeleton class="h-24 rounded-xl" />
      </div>
      <USkeleton v-for="n in 5" :key="n" class="h-16 rounded-xl" />
    </div>

    <UAlert
      v-else-if="estado === 'error'"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="error"
      :actions="[{ label: 'Reintentar', color: 'neutral', variant: 'outline', onClick: cargar }]"
    />

    <template v-else>
      <div class="grid grid-cols-2 gap-3">
        <TarjetaIndicador
          titulo="Por cobrar"
          icono="i-lucide-hand-coins"
          :valor="datos.porCobrar"
          destacada
        />
        <TarjetaIndicador
          titulo="Clientes que deben"
          icono="i-lucide-users"
          :texto="String(datos.conDeuda)"
          :detalle="`De ${datos.clientes.length} con fiado`"
        />
      </div>

      <UEmpty
        v-if="!datos.clientes.length"
        icon="i-lucide-notebook-pen"
        title="Aún no se le fía a nadie"
        :description="
          puedeDarCupo
            ? 'Dale cupo a un cliente para poder fiarle en la caja.'
            : 'La gerencia le da el cupo a cada cliente.'
        "
        class="rounded-xl ring-1 ring-default"
      />

      <template v-else>
        <div class="flex flex-wrap items-center gap-3">
          <UInput
            v-model="busqueda"
            icon="i-lucide-search"
            size="lg"
            class="w-full min-w-0 sm:w-auto sm:flex-1"
            placeholder="Nombre o documento"
            aria-label="Buscar cliente"
          />
          <USwitch v-model="soloConDeuda" label="Solo los que deben" />
        </div>

        <ul
          v-if="visibles.length"
          class="divide-y divide-default overflow-hidden rounded-xl bg-default ring-1 ring-default"
        >
          <li v-for="cuenta in visibles" :key="cuenta.id">
            <FilaCuentaDeFiado :cuenta="cuenta" @ver="ver(cuenta)" />
          </li>
        </ul>
        <p v-else class="py-6 text-center text-muted">Nadie coincide con la búsqueda.</p>
      </template>
    </template>

    <USlideover
      v-model:open="abierto"
      :side="pantallaGrande ? 'right' : 'bottom'"
      :title="elegidoNombre"
      description="Estado de cuenta de fiado"
      :ui="{ content: pantallaGrande ? 'max-w-lg' : 'max-h-[92dvh]' }"
    >
      <template #body>
        <EstadoDeCuenta
          v-if="elegidoId"
          :key="elegidoId"
          :cliente-id="elegidoId"
          @cambio="alCambiar"
        />
      </template>
    </USlideover>

    <UModal
      v-model:open="dandoCupo"
      title="Dar cupo a un cliente"
      description="Búscalo o regístralo; luego escribe cuánto se le puede fiar."
    >
      <template #body>
        <SelectorCliente v-model="nuevo" etiqueta="Buscar al cliente" :abrir="dandoCupo" />
      </template>
    </UModal>
  </div>
</template>
