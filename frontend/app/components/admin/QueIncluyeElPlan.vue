<!--
  Qué trae el plan del negocio: cada módulo opcional, con una marca si lo tiene o un candado si
  no, y cuántos usuarios puede tener. Va dentro de "Tu plan de Zenda" en la configuración. Lo
  que viene en todos los planes (mesas, pedidos, cocina, caja, menú) no se lista: siempre está.
  Solo se listan los módulos que puede tener su tipo de negocio (Zenda o SuperZenda).
-->
<script setup>
const props = defineProps({
  /** Los módulos activos del negocio (`modulos` de GET /negocios/actual). */
  modulos: { type: /** @type {import('vue').PropType<string[]>} */ (Array), required: true },
  /** Límite de usuarios; null = ilimitados. */
  maxUsuarios: {
    type: /** @type {import('vue').PropType<number | null>} */ (Number),
    default: null,
  },
  /** Tipo del negocio (sin él, restaurante). */
  tipoNegocio: { type: String, default: 'restaurante' },
});

const idTitulo = useId();
const lista = computed(() =>
  modulosDelNicho(props.tipoNegocio).map((clave) => ({
    clave,
    nombre: nombreDelModulo(clave),
    incluido: props.modulos.includes(clave),
  })),
);
const usuarios = computed(() =>
  props.maxUsuarios === null ? 'Usuarios ilimitados' : `Hasta ${props.maxUsuarios} usuarios`,
);
</script>

<template>
  <div class="space-y-3 border-t border-default pt-4">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h3 :id="idTitulo" class="font-semibold text-highlighted">Qué incluye</h3>
      <p class="cifra inline-flex items-center gap-1.5 text-sm text-toned">
        <UIcon name="i-lucide-users" class="size-4 text-muted" />
        {{ usuarios }}
        <span class="text-muted">{{
          tipoNegocio === 'restaurante'
            ? '(sin contar cocina ni domiciliarios)'
            : '(dueños, administradores y cajeros)'
        }}</span>
      </p>
    </div>
    <ul :aria-labelledby="idTitulo" class="grid gap-2 sm:grid-cols-2">
      <li
        v-for="modulo in lista"
        :key="modulo.clave"
        class="flex min-h-11 items-center gap-2.5 rounded-lg px-3 py-2 text-sm ring-1"
        :class="
          modulo.incluido
            ? 'bg-success-50/60 text-highlighted ring-success-200 dark:bg-success-400/10 dark:ring-success-400/20'
            : 'bg-elevated/50 text-muted ring-default'
        "
      >
        <UIcon
          :name="modulo.incluido ? 'i-lucide-circle-check' : 'i-lucide-lock'"
          class="size-4.5 shrink-0"
          :class="modulo.incluido ? 'text-success' : 'text-dimmed'"
        />
        <span class="min-w-0 flex-1">{{ modulo.nombre }}</span>
        <span class="sr-only">{{ modulo.incluido ? 'incluido' : 'no incluido' }}</span>
        <span v-if="!modulo.incluido" aria-hidden="true" class="text-xs text-dimmed">
          No incluido
        </span>
      </li>
    </ul>
  </div>
</template>
