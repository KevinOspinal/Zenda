<!--
  Planes de Zenda en la consola: los que se ofrecen, en su orden, con sus precios, su límite de
  usuarios, sus módulos y cuántos negocios tiene cada uno; los archivados, aparte.
  - Una pestaña por tipo de negocio: los planes de Zenda (restaurantes) y los de SuperZenda
    (supermercados). Un plan nuevo es del tipo de la pestaña.
  - Crear y editar abren el formulario al lado (o desde abajo en el celular). Si un cambio les
    llega a los negocios que tienen el plan, el formulario pide confirmarlo antes de guardar.
  - Archivar pide confirmación: ya no se puede asignar, pero quien lo tiene lo conserva.
    Volver a ofrecerlo no quita nada a nadie: no la pide.
-->
<script setup>
definePageMeta({ layout: 'consola' });

/** @typedef {import('~/stores/planesConsola.js').PlanDeLaConsola} PlanDeLaConsola */

const toast = useToast();
const pantallaGrande = useMediaQuery('(min-width: 1024px)');
const planes = usePlanesConsolaStore();
// Siempre al día al entrar (cuántos negocios tiene cada uno cambia), sin volver al skeleton.
planes.cargar({ forzar: true });

// ── Tipo de negocio: una pestaña para cada uno ──
const tipoElegido = ref(/** @type {import('~/utils/nichos.js').TipoNegocio} */ ('restaurante'));
const pestanas = computed(() =>
  TIPOS_NEGOCIO.map((tipo) => ({
    label: datosDelNicho(tipo).marca,
    icon: datosDelNicho(tipo).icono,
    value: tipo,
    badge: {
      label: String(planesDelNicho(planes.ofrecidos, tipo).length),
      color: /** @type {const} */ ('neutral'),
      variant: /** @type {const} */ ('subtle'),
    },
  })),
);
const nicho = computed(() => datosDelNicho(tipoElegido.value));
const ofrecidos = computed(() => planesDelNicho(planes.ofrecidos, tipoElegido.value));
const archivados = computed(() => planesDelNicho(planes.archivados, tipoElegido.value));

// ── Crear y editar ──
const formularioAbierto = ref(false);
const editado = ref(/** @type {PlanDeLaConsola | null} */ (null));
/** @param {PlanDeLaConsola | null} plan Sin plan, se crea uno nuevo. */
function abrirFormulario(plan) {
  editado.value = plan;
  formularioAbierto.value = true;
}
/**
 * @param {PlanDeLaConsola} plan
 * @param {number} llegoA
 */
function alGuardar(plan, llegoA) {
  const eraNuevo = !editado.value;
  formularioAbierto.value = false;
  planes.guardar(plan);
  toast.add({
    title: eraNuevo ? 'Plan creado' : 'Plan guardado',
    description: eraNuevo
      ? `${plan.nombre} ya se puede asignar a los negocios.`
      : llegoA > 0
        ? `Les llegó a ${cuantosNegocios(llegoA)}.`
        : plan.nombre,
    icon: 'i-lucide-circle-check',
    color: 'success',
  });
}

// ── Archivar y volver a ofrecer ──
const confirmandoArchivo = ref(false);
const aArchivar = ref(/** @type {PlanDeLaConsola | null} */ (null));
/** @param {PlanDeLaConsola} plan */
function pedirArchivar(plan) {
  aArchivar.value = plan;
  confirmandoArchivo.value = true;
}
/** Qué pasa al archivarlo: quién lo tiene lo conserva. */
const descripcionDelArchivo = computed(() => {
  const negocios = aArchivar.value?.negocios ?? 0;
  const quienLoTiene =
    negocios === 0
      ? 'Ningún negocio lo tiene.'
      : negocios === 1
        ? 'El negocio que lo tiene lo conserva, con lo que trae hoy.'
        : `Los ${negocios} negocios que lo tienen lo conservan, con lo que trae hoy.`;
  return `Ya no se podrá asignar a un negocio, ni al crearlo ni al registrar un pago. ${quienLoTiene} Lo puedes volver a ofrecer cuando quieras.`;
});

/**
 * @param {PlanDeLaConsola} plan
 * @param {boolean} archivado
 */
async function cambiarArchivo(plan, archivado) {
  try {
    planes.guardar(await useApiConsola().patch(`/plataforma/planes/${plan.clave}`, { archivado }));
    confirmandoArchivo.value = false;
    toast.add({
      title: archivado ? `${plan.nombre} quedó archivado` : `${plan.nombre} se ofrece de nuevo`,
      description: archivado
        ? 'Ya no se puede asignar. Quien lo tiene lo conserva.'
        : 'Ya se puede asignar a los negocios.',
      icon: archivado ? 'i-lucide-archive' : 'i-lucide-archive-restore',
      color: archivado ? 'neutral' : 'success',
    });
  } catch (fallo) {
    toast.add({
      title: archivado ? 'No pudimos archivarlo' : 'No pudimos volver a ofrecerlo',
      description: fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO,
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
  }
}
</script>

<template>
  <div class="mx-auto max-w-7xl space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <UTabs
        v-model="tipoElegido"
        :items="pestanas"
        :content="false"
        size="lg"
        class="w-full sm:w-auto"
        :ui="{ leadingIcon: 'max-sm:hidden' }"
        aria-label="Tipo de negocio"
      />
      <UButton size="lg" icon="i-lucide-plus" label="Crear plan" @click="abrirFormulario(null)" />
    </div>
    <p class="-mt-2 text-pretty text-muted">
      Los planes de {{ nicho.marca }}, para {{ nicho.descripcion.toLowerCase() }}. Un cambio les
      llega a los negocios que tienen el plan.
    </p>

    <!-- Cargando: las tarjetas con su forma. -->
    <div
      v-if="planes.estadoCarga === 'cargando' || planes.estadoCarga === 'sin_cargar'"
      class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
      aria-busy="true"
    >
      <USkeleton v-for="n in 3" :key="n" class="h-96 rounded-xl" />
    </div>

    <UEmpty
      v-else-if="planes.estadoCarga === 'error'"
      icon="i-lucide-wifi-off"
      title="No pudimos cargar los planes"
      :description="planes.errorCarga"
      :actions="[
        { label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: () => planes.cargar() },
      ]"
    />

    <template v-else>
      <section class="space-y-3" aria-labelledby="titulo-ofrecidos">
        <h2 id="titulo-ofrecidos" class="sr-only">Planes que se ofrecen</h2>
        <UEmpty
          v-if="!ofrecidos.length"
          icon="i-lucide-layers"
          :title="`${nicho.marca} no tiene planes para ofrecer`"
          description="Crea uno o vuelve a ofrecer uno archivado."
        />
        <div v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <TarjetaPlan
            v-for="plan in ofrecidos"
            :key="plan.clave"
            :plan="plan"
            @editar="abrirFormulario(plan)"
            @archivar="pedirArchivar(plan)"
          />
        </div>
      </section>

      <section
        v-if="archivados.length"
        class="space-y-3 border-t border-default pt-6"
        aria-labelledby="titulo-archivados"
      >
        <div>
          <h2 id="titulo-archivados" class="text-lg font-semibold text-highlighted">Archivados</h2>
          <p class="text-sm text-pretty text-muted">
            Ya no se pueden asignar. Los negocios que los tienen los conservan.
          </p>
        </div>
        <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <TarjetaPlan
            v-for="plan in archivados"
            :key="plan.clave"
            :plan="plan"
            @reactivar="cambiarArchivo(plan, false)"
          />
        </div>
      </section>
    </template>

    <USlideover
      v-model:open="formularioAbierto"
      :side="pantallaGrande ? 'right' : 'bottom'"
      :title="editado ? `Editar ${editado.nombre}` : `Crear plan de ${nicho.marca}`"
      :description="
        editado
          ? `Lo tienen ${cuantosNegocios(editado.negocios)}.`
          : 'Queda de último en la lista y se puede asignar de una vez.'
      "
      :ui="{ content: pantallaGrande ? 'sm:max-w-xl' : 'max-h-[92dvh]' }"
    >
      <template #body>
        <FormularioPlan
          :key="editado?.clave ?? `nuevo-${tipoElegido}`"
          :plan="editado"
          :tipo-negocio="tipoElegido"
          @guardado="alGuardar"
          @cancelar="formularioAbierto = false"
        />
      </template>
    </USlideover>

    <UModal
      v-model:open="confirmandoArchivo"
      :title="`¿Archivar ${aArchivar?.nombre ?? ''}?`"
      :description="descripcionDelArchivo"
    >
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            size="lg"
            label="Cancelar"
            @click="confirmandoArchivo = false"
          />
          <UButton
            color="neutral"
            size="lg"
            icon="i-lucide-archive"
            label="Archivar"
            loading-auto
            @click="aArchivar && cambiarArchivo(aArchivar, true)"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
