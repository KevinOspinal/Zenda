<!--
  Layout principal (con sesión). Se adapta al dispositivo:
  - Celular: encabezado arriba y navegación inferior, al alcance del pulgar.
  - Tablet horizontal y PC: barra lateral con las secciones y el menú del usuario.
  Las secciones salen del rol, del tipo y del plan del negocio (utils/roles.js); el título, de
  la sección de la página. La marca es la del tipo de negocio: Zenda o SuperZenda. Lo que no trae el plan sale del menú; si alguien llega a esa página, ve "Esto
  viene en el plan…" (SegunElPlan, en app.vue).
-->
<script setup>
const sesion = useSesionStore();
const conexion = useConexionStore();
const pedidos = usePedidosStore();
const ruta = useRoute();

const secciones = computed(() =>
  sesion.rol ? seccionesDe(sesion.rol, sesion.modulos, sesion.tipoNegocio) : [],
);
const seccionActual = computed(() => SECCIONES.find((s) => s.id === ruta.meta.seccion));
/** Título: el de la sección, o el que defina la página (por ejemplo, el detalle de un pedido). */
const titulo = computed(
  () =>
    (seccionActual.value && seccionDelNicho(seccionActual.value, sesion.tipoNegocio).etiqueta) ??
    /** @type {string | undefined} */ (ruta.meta.titulo) ??
    sesion.marca,
);

/** Platos listos del mesero, sobre la sección Avisos. */
const insignias = computed(() =>
  // Avisos cuenta mesas con platos listos, no platos: así el número no se dispara.
  sesion.rol === 'mesero'
    ? { avisos: pedidos.pedidosConPlatosListos(sesion.usuario?.id).length }
    : {},
);

useHead(() => ({
  title: titulo.value === sesion.marca ? sesion.marca : `${titulo.value} · ${sesion.marca}`,
}));
</script>

<template>
  <div class="min-h-dvh bg-default lg:flex">
    <BarraLateral
      :secciones="secciones"
      :insignias="insignias"
      :nicho="sesion.tipoNegocio"
      class="hidden lg:flex"
    />

    <div class="flex min-w-0 flex-1 flex-col">
      <header
        class="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-default bg-default/85 px-4 backdrop-blur lg:px-8"
      >
        <div class="flex min-w-0 items-center gap-3">
          <LogoZenda compacto :nicho="sesion.tipoNegocio" class="lg:hidden" />
          <div class="min-w-0">
            <h1 class="truncate text-lg font-bold text-highlighted">
              {{ titulo }}
            </h1>
            <p class="truncate text-xs text-muted xl:hidden">{{ sesion.negocio?.nombre }}</p>
          </div>
        </div>
        <IndicadorConexion :estado="conexion.estado" />
      </header>

      <!-- Espacio abajo en el celular para que la navegación no tape el contenido. -->
      <main class="flex-1 px-4 pt-6 pb-28 lg:px-8 lg:pb-10">
        <!-- Prueba gratis, plan por vencer o vencido: solo para el dueño y Zenda. -->
        <AvisoDelPlan class="mb-6" />
        <slot />
      </main>
    </div>

    <NavegacionInferior :secciones="secciones" :insignias="insignias" class="lg:hidden" />
  </div>
</template>
