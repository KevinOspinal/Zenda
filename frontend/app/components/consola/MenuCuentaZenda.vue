<!--
  Menú de la cuenta de Zenda en la consola: quién está en la sesión, hasta qué hora va la
  sesión (dura unas horas desde el ingreso; renovarla no la alarga) y salir.
  Va al pie de la barra lateral (tablet y PC) y en el encabezado del celular (`compacto`).
-->
<script setup>
defineProps({
  /** Solo el avatar. */
  compacto: { type: Boolean, default: false },
  /** Hacia dónde abre el menú: arriba en la barra lateral, abajo en el encabezado. */
  lado: {
    type: /** @type {import('vue').PropType<'top' | 'bottom'>} */ (String),
    default: 'top',
  },
});

const consola = useSesionConsolaStore();

const opciones = computed(() => [
  [
    {
      type: /** @type {const} */ ('label'),
      label: consola.cuenta?.email ?? '',
    },
    {
      type: /** @type {const} */ ('label'),
      label: consola.sesionHasta
        ? `La sesión va hasta las ${formatearHora(consola.sesionHasta)}`
        : '',
      icon: 'i-lucide-clock',
    },
  ],
  [
    {
      label: 'Cerrar sesión',
      icon: 'i-lucide-log-out',
      color: /** @type {const} */ ('error'),
      onSelect: () => consola.salir(),
    },
  ],
]);
</script>

<template>
  <UDropdownMenu
    :items="opciones"
    :content="{ side: lado, align: lado === 'top' ? 'start' : 'end' }"
    :class="!compacto && 'w-full'"
  >
    <UButton
      color="neutral"
      variant="ghost"
      :block="!compacto"
      class="gap-3 px-2 py-2"
      :class="compacto ? 'justify-center' : 'justify-start'"
      :aria-label="`Opciones de ${consola.cuenta?.nombre ?? 'la cuenta'}`"
    >
      <UAvatar :alt="consola.cuenta?.nombre" size="md" />
      <span v-if="!compacto" class="min-w-0 flex-1 text-left">
        <span class="block truncate font-semibold text-highlighted">
          {{ consola.cuenta?.nombre }}
        </span>
        <span class="block truncate text-xs text-muted">Equipo de Zenda</span>
      </span>
      <UIcon v-if="!compacto" name="i-lucide-chevrons-up-down" class="size-4 shrink-0 text-muted" />
    </UButton>
  </UDropdownMenu>
</template>
