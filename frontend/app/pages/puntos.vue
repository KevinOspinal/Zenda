<!--
  Puntos por compra (SuperZenda, supervisor y gerencia): quiénes tienen puntos y cuántos hay.
  - Arriba, las reglas del programa (la gerencia las cambia en Configuración), los puntos que hay
    en total con lo que valen (lo que el negocio debe en puntos) y cuántos clientes tienen.
  - La lista: primero los que más tienen; se busca por nombre o documento.
  - Tocar un cliente abre su historial (HistorialDePuntos).
  Los puntos se ganan y se usan en la caja, al cobrar a nombre del cliente.
-->
<script setup>
definePageMeta({ seccion: 'puntos' });

const sesion = useSesionStore();
const pantallaGrande = useMediaQuery('(min-width: 1024px)');
const configura = computed(() => puede(sesion.rol, 'configurarNegocio'));

const estado = ref(/** @type {'cargando' | 'error' | 'listo'} */ ('cargando'));
const error = ref('');
const datos = ref(
  /** @type {{ reglas: import('~/utils/puntos.js').ReglasDePuntos, enCirculacion: number,
   *   valorEnPesos: string | null, conPuntos: number,
   *   clientes: import('~/utils/puntos.js').ClienteConPuntos[] }} */ ({
    reglas: { pesosPorPunto: null, valorDelPunto: null },
    enCirculacion: 0,
    valorEnPesos: null,
    conPuntos: 0,
    clientes: [],
  }),
);
const apagado = computed(() => !datos.value.reglas.pesosPorPunto);

async function cargar() {
  estado.value = 'cargando';
  try {
    datos.value = await useApi().get('/puntos');
    estado.value = 'listo';
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    estado.value = 'error';
  }
}
cargar();

// ── Buscar ──
const busqueda = ref('');
const visibles = computed(() => {
  const texto = sinTildes(busqueda.value.trim().toLowerCase());
  const digitos = texto.replace(/\D/g, '');
  if (!texto) return datos.value.clientes;
  return datos.value.clientes.filter(
    (cliente) =>
      sinTildes(cliente.nombre.toLowerCase()).includes(texto) ||
      (digitos.length >= 3 && cliente.numeroDocumento.includes(digitos)),
  );
});

/** @param {string} texto */
function sinTildes(texto) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// ── Historial ──
const elegido = ref(/** @type {{ id: string, nombre: string } | null} */ (null));
const abierto = computed({
  get: () => Boolean(elegido.value),
  set: (valor) => !valor && (elegido.value = null),
});
</script>

<template>
  <div class="space-y-5">
    <div>
      <h1 class="text-2xl font-bold text-highlighted">Puntos</h1>
      <p class="text-muted">
        Los clientes ganan puntos con cada compra y pagan con ellos en la caja.
      </p>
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
      <!-- Las reglas del programa. -->
      <UAlert
        v-if="apagado"
        color="warning"
        variant="subtle"
        icon="i-lucide-star-off"
        title="El programa de puntos está apagado"
        :description="
          configura
            ? 'Enciéndelo en Configuración: cada cuántos pesos se gana un punto y cuánto vale.'
            : 'La gerencia lo enciende en Configuración.'
        "
        :actions="
          configura
            ? [{ label: 'Ir a Configuración', to: '/admin/configuracion', color: 'warning' }]
            : []
        "
      />
      <p v-else class="flex flex-wrap items-center gap-x-2 text-sm text-muted">
        <UIcon name="i-lucide-star" class="size-4 text-warning" />
        <span>
          1 punto por cada {{ formatearPesos(datos.reglas.pesosPorPunto ?? 0) }} pagados
          <template v-if="datos.reglas.valorDelPunto">
            · cada punto vale {{ formatearPesos(datos.reglas.valorDelPunto) }} al pagar
          </template>
        </span>
        <ULink v-if="configura" to="/admin/configuracion" class="text-primary">Cambiar</ULink>
      </p>

      <div class="grid grid-cols-2 gap-3">
        <TarjetaIndicador
          titulo="Puntos de los clientes"
          icono="i-lucide-star"
          :texto="formatearPuntos(datos.enCirculacion)"
          :detalle="datos.valorEnPesos ? `Valen ${formatearPesos(datos.valorEnPesos)}` : ''"
          destacada
        />
        <TarjetaIndicador
          titulo="Clientes con puntos"
          icono="i-lucide-users"
          :texto="String(datos.conPuntos)"
        />
      </div>

      <UEmpty
        v-if="!datos.clientes.length"
        icon="i-lucide-star"
        title="Aún nadie tiene puntos"
        description="Al cobrar en la caja a nombre de un cliente, gana puntos con su compra."
        class="rounded-xl ring-1 ring-default"
      />

      <template v-else>
        <UInput
          v-model="busqueda"
          icon="i-lucide-search"
          size="lg"
          class="w-full"
          placeholder="Nombre o documento"
          aria-label="Buscar cliente"
        />
        <ul
          v-if="visibles.length"
          class="divide-y divide-default overflow-hidden rounded-xl bg-default ring-1 ring-default"
        >
          <li v-for="cliente in visibles" :key="cliente.id">
            <FilaClienteConPuntos :cliente="cliente" @ver="elegido = cliente" />
          </li>
        </ul>
        <p v-else class="py-6 text-center text-muted">Nadie coincide con la búsqueda.</p>
      </template>
    </template>

    <USlideover
      v-model:open="abierto"
      :side="pantallaGrande ? 'right' : 'bottom'"
      :title="elegido?.nombre ?? ''"
      description="Puntos e historial"
      :ui="{ content: pantallaGrande ? 'max-w-lg' : 'max-h-[92dvh]' }"
    >
      <template #body>
        <HistorialDePuntos v-if="elegido" :key="elegido.id" :cliente-id="elegido.id" />
      </template>
    </USlideover>
  </div>
</template>
