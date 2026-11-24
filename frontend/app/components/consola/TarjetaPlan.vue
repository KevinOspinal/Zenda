<!--
  Un plan en la consola de Zenda: su nombre y su clave, para quién es, sus precios, su límite de
  usuarios, qué módulos trae (los demás con candado) y cuántos negocios lo tienen.
  - El plan por defecto (con el que empiezan los negocios nuevos de su tipo) lo dice y no se
    archiva.
  - Solo se listan los módulos que puede traer un plan de su tipo de negocio.
  - Uno archivado se ve apagado y se puede volver a ofrecer.
-->
<script setup>
/** @typedef {import('~/stores/planesConsola.js').PlanDeLaConsola} PlanDeLaConsola */

const props = defineProps({
  plan: {
    type: /** @type {import('vue').PropType<PlanDeLaConsola>} */ (Object),
    required: true,
  },
});
const emit = defineEmits({
  editar: () => true,
  archivar: () => true,
  reactivar: () => true,
});

const porDefecto = computed(() => esPlanInicial(props.plan.clave));
const modulos = computed(() =>
  modulosDelNicho(props.plan.tipoNegocio).map((clave) => ({
    clave,
    nombre: nombreDelModulo(clave),
    incluido: props.plan.modulos.includes(clave),
  })),
);
</script>

<template>
  <article
    class="flex flex-col gap-4 rounded-xl p-5 ring-1"
    :class="plan.archivado ? 'bg-elevated/40 ring-default' : 'bg-default ring-default'"
  >
    <header class="space-y-1">
      <div class="flex flex-wrap items-center gap-2">
        <h3 class="text-lg font-semibold text-highlighted">{{ plan.nombre }}</h3>
        <UBadge
          v-if="porDefecto"
          color="primary"
          variant="soft"
          size="sm"
          icon="i-lucide-star"
          label="Por defecto"
        />
        <UBadge
          v-if="plan.archivado"
          color="neutral"
          variant="subtle"
          size="sm"
          icon="i-lucide-archive"
          label="Archivado"
        />
      </div>
      <p class="font-mono text-xs text-muted">{{ plan.clave }}</p>
      <p v-if="plan.descripcion" class="text-sm text-pretty text-toned">{{ plan.descripcion }}</p>
    </header>

    <div>
      <p class="cifra text-2xl font-bold text-highlighted">
        {{ formatearPesos(plan.precioMensual) }}
        <span class="text-sm font-normal text-muted">al mes</span>
      </p>
      <p class="cifra text-sm text-muted">{{ formatearPesos(plan.precioAnual) }} al año</p>
    </div>

    <div class="space-y-2 border-t border-default pt-4">
      <p class="flex items-center gap-1.5 text-sm font-medium text-highlighted">
        <UIcon name="i-lucide-users" class="size-4 text-muted" />
        {{ usuariosDelPlan(plan.maxUsuarios) }}
      </p>
      <p
        v-if="plan.tipoNegocio === 'supermercado'"
        class="flex items-center gap-1.5 text-sm font-medium text-highlighted"
      >
        <UIcon name="i-lucide-calculator" class="size-4 text-muted" />
        {{ cajasDelPlan(plan.maxCajas ?? null) }}
      </p>
      <ul class="space-y-1.5 text-sm" :aria-label="`Módulos de ${plan.nombre}`">
        <li
          v-for="modulo in modulos"
          :key="modulo.clave"
          class="flex items-center gap-2"
          :class="modulo.incluido ? 'text-toned' : 'text-dimmed'"
        >
          <UIcon
            :name="modulo.incluido ? 'i-lucide-circle-check' : 'i-lucide-lock'"
            class="size-4 shrink-0"
            :class="modulo.incluido ? 'text-success' : ''"
          />
          {{ modulo.nombre }}
          <span class="sr-only">{{ modulo.incluido ? '(incluido)' : '(no incluido)' }}</span>
        </li>
      </ul>
    </div>

    <footer
      class="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-default pt-4"
    >
      <p class="flex items-center gap-1.5 text-sm text-muted">
        <UIcon name="i-lucide-store" class="size-4" />
        <span class="cifra">{{ cuantosNegocios(plan.negocios) }}</span>
      </p>
      <div class="flex gap-1">
        <template v-if="plan.archivado">
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-archive-restore"
            label="Volver a ofrecer"
            @click="emit('reactivar')"
          />
        </template>
        <template v-else>
          <UButton
            v-if="!porDefecto"
            color="neutral"
            variant="ghost"
            icon="i-lucide-archive"
            label="Archivar"
            @click="emit('archivar')"
          />
          <UButton
            color="neutral"
            variant="outline"
            icon="i-lucide-pencil"
            label="Editar"
            @click="emit('editar')"
          />
        </template>
      </div>
    </footer>
  </article>
</template>
