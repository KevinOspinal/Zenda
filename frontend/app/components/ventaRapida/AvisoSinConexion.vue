<!--
  El aviso de la caja rápida cuando no hay internet o hay ventas guardadas en el equipo (S7):
  - Sin internet: se sigue vendiendo con el catálogo del equipo (y de cuándo es). Las ventas se
    guardan y se envían solas.
  - Con internet y ventas guardadas: cuántas faltan y si se están enviando.
  - Con alguna venta con problema: lo dice en rojo, para que alguien la resuelva.
  "Ver" abre la lista (VentasSinEnviar).
-->
<script setup>
const emit = defineEmits({ ver: () => true });

const cajaSinConexion = useCajaSinConexionStore();
const ahora = useAhora(30_000);

const cuantas = computed(() => cajaSinConexion.ventas.length);
const textoCuantas = computed(() =>
  cuantas.value === 1 ? '1 venta sin enviar' : `${cuantas.value} ventas sin enviar`,
);
const deCuando = computed(() => {
  const { actualizadoEn, productos } = cajaSinConexion.catalogo;
  if (!actualizadoEn) return 'Este equipo todavía no tiene el catálogo guardado.';
  return `Catálogo del equipo: ${productos} productos, ${haceCuanto(actualizadoEn, ahora.value)}.`;
});

const aviso = computed(() => {
  if (cajaSinConexion.conProblema.length) {
    const problemas = cajaSinConexion.conProblema.length;
    return {
      color: /** @type {const} */ ('error'),
      icono: 'i-lucide-circle-alert',
      titulo:
        problemas === 1
          ? 'Una venta guardada no entró'
          : `${problemas} ventas guardadas no entraron`,
      descripcion: 'Revísala: no se borra sola y la caja no se puede cerrar hasta resolverla.',
    };
  }
  if (cajaSinConexion.sinConexion) {
    return {
      color: /** @type {const} */ ('warning'),
      icono: 'i-lucide-cloud-off',
      titulo: 'Sin internet: sigue vendiendo',
      descripcion: `Las ventas se guardan en este equipo y se envían solas. ${deCuando.value}`,
    };
  }
  if (cuantas.value) {
    return {
      color: /** @type {const} */ ('info'),
      icono: 'i-lucide-cloud-upload',
      titulo: cajaSinConexion.enviando ? `Enviando ${textoCuantas.value}…` : textoCuantas.value,
      descripcion: 'Volvió el internet: se están enviando las ventas guardadas en este equipo.',
    };
  }
  return null;
});
</script>

<template>
  <UAlert
    v-if="aviso"
    :color="aviso.color"
    variant="subtle"
    :icon="aviso.icono"
    :title="aviso.titulo"
    :description="aviso.descripcion"
    :actions="
      cuantas
        ? [
            {
              label: `Ver (${cuantas})`,
              color: 'neutral',
              variant: 'outline',
              onClick: () => emit('ver'),
            },
          ]
        : []
    "
    role="status"
    aria-live="polite"
  />
</template>
