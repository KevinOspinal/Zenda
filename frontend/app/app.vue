<!--
  Raíz de la app. <UApp> activa en todas las pantallas los toasts, tooltips y modales de
  Nuxt UI, con los textos de sus componentes en español.
-->
<script setup>
import { es } from '@nuxt/ui/locale';

const sesion = useSesionStore();
const consola = useSesionConsolaStore();
const ruta = useRoute();

// Si la sesión termina (el usuario salió, venció o se cerró desde otro dispositivo),
// la app vuelve al ingreso. El ingreso muestra el motivo, si lo hay. La sesión del negocio y la
// de la consola son aparte: si termina una, solo saca de sus propias páginas.
watch(
  () => sesion.activa,
  (activa, estabaActiva) => {
    if (estabaActiva && !activa && !esRutaDeConsola(ruta.path)) {
      navigateTo('/ingresar', { replace: true });
    }
  },
);
watch(
  () => consola.activa,
  (activa, estabaActiva) => {
    if (estabaActiva && !activa && esRutaDeConsola(ruta.path)) {
      navigateTo(INGRESO_CONSOLA, { replace: true });
    }
  },
);
</script>

<template>
  <!-- Toasts arriba al centro: en el celular la navegación va abajo y no deben taparla. -->
  <UApp :locale="es" :toaster="{ position: 'top-center', max: 3 }">
    <NuxtLayout>
      <!-- Si el plan del negocio no trae el módulo de la página, se ve "Esto viene en el plan…".
           Si la app se abrió sin internet, solo las páginas que funcionan así (SoloConInternet). -->
      <NuxtPage v-slot="{ Component, route }">
        <SoloConInternet :disponible="route.meta.sinInternet === true">
          <SegunElPlan :seccion="/** @type {string | undefined} */ (route.meta.seccion)">
            <component :is="Component" />
          </SegunElPlan>
        </SoloConInternet>
      </NuxtPage>
    </NuxtLayout>
    <!-- El recibo o la precuenta que se está imprimiendo: solo se ve en el papel. -->
    <DocumentoParaImprimir />
  </UApp>
</template>
