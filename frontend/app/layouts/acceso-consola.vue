<!--
  Layout del ingreso a la consola de Zenda: una tarjeta centrada sobre el fondo índigo de la
  marca, con el logo y el sello de la consola. Es a propósito distinto del ingreso de los
  negocios: aquí entra solo el equipo de Zenda.
-->
<script setup>
const anio = new Date().getFullYear();
</script>

<template>
  <div class="relative isolate flex min-h-dvh flex-col bg-primary-950 text-primary-50">
    <!-- Fondo: dos brillos suaves (decorativo). -->
    <div aria-hidden="true" class="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div class="absolute -top-32 -left-24 size-112 rounded-full bg-primary-600/30 blur-3xl" />
      <div
        class="absolute -right-24 -bottom-24 size-104 rounded-full bg-secondary-600/20 blur-3xl"
      />
    </div>

    <main class="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
      <LogoZenda sobre-marca />
      <div
        class="w-full max-w-md rounded-2xl bg-default p-6 text-default shadow-2xl ring-1 ring-default motion-safe:animate-aparecer sm:p-8"
      >
        <slot />
      </div>
    </main>

    <footer class="px-6 py-6 text-center text-xs text-primary-200/70">
      Solo para el equipo de Zenda · © {{ anio }} Zenda
    </footer>
  </div>
</template>
