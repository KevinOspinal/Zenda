<!--
  Layout de la consola de Zenda (con su sesión). Como el del negocio, se adapta al dispositivo:
  - Celular: encabezado arriba (con el sello de la consola y la cuenta) y navegación inferior.
  - Tablet horizontal y PC: barra lateral con el sello, las secciones y la cuenta al pie.
  El sello "Consola de Zenda" siempre está a la vista: aquí se manejan todos los negocios.
  El título es el de la sección, o el que defina la página (por ejemplo, la ficha de un negocio).
-->
<script setup>
const ruta = useRoute();

const seccionActual = computed(() =>
  SECCIONES_CONSOLA.find((seccion) => estaEnLaSeccion(ruta.path, seccion.ruta)),
);
const titulo = computed(
  () =>
    /** @type {string | undefined} */ (ruta.meta.titulo) ??
    seccionActual.value?.etiqueta ??
    'Consola',
);

useHead(() => ({ title: `${titulo.value} · Consola de Zenda` }));
</script>

<template>
  <div class="min-h-dvh bg-default lg:flex">
    <BarraLateral
      :secciones="/** @type {any} */ (SECCIONES_CONSOLA)"
      class="hidden lg:flex"
      aria-label="Navegación de la consola"
    >
      <template #contexto="{ compacta }">
        <div :class="compacta ? 'flex justify-center pt-4' : 'px-5 pt-5 pb-3'">
          <SelloConsola :compacto="compacta" />
          <p v-if="!compacta" class="mt-2 text-xs text-pretty text-muted">
            Todos los negocios y sus planes.
          </p>
        </div>
      </template>
      <template #pie="{ compacta }">
        <MenuCuentaZenda :compacto="compacta" />
      </template>
    </BarraLateral>

    <div class="flex min-w-0 flex-1 flex-col">
      <header
        class="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-default bg-default/85 px-4 backdrop-blur lg:px-8"
      >
        <div class="flex min-w-0 items-center gap-3">
          <LogoZenda compacto class="lg:hidden" />
          <div class="min-w-0">
            <h1 class="truncate text-lg font-bold text-highlighted">{{ titulo }}</h1>
            <p class="truncate text-xs font-medium text-primary lg:hidden">Consola de Zenda</p>
          </div>
        </div>
        <MenuCuentaZenda compacto lado="bottom" class="lg:hidden" />
      </header>

      <!-- Espacio abajo en el celular para que la navegación no tape el contenido. -->
      <main class="flex-1 px-4 pt-6 pb-28 lg:px-8 lg:pb-10">
        <slot />
      </main>
    </div>

    <NavegacionInferior
      :secciones="/** @type {any} */ (SECCIONES_CONSOLA)"
      class="lg:hidden"
      aria-label="Navegación de la consola"
    />
  </div>
</template>
