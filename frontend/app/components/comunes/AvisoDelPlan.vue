<!--
  Aviso del plan de Zenda arriba de la app, para el dueño y el administrador de Zenda (ver
  avisoDeSuscripcion en utils/suscripcion.js):
  - En prueba o por vencer: azul o amarillo; se puede ocultar por hoy.
  - Vencida (en los días de gracia): rojo, no se oculta.
  - Suspendida: solo lo ve el administrador de Zenda, porque los demás no pueden entrar.
  El botón abre WhatsApp de Zenda con el mensaje listo. Al administrador de Zenda lo lleva a
  Configuración, donde registra el pago.
  Si la app queda abierta de un día para otro, al cambiar el día se piden de nuevo los días
  que quedan.
-->
<script setup>
const sesion = useSesionStore();

const ahora = useAhora(60_000);
const hoy = computed(() => diaEnColombia(ahora.value));
// Si falla (por ejemplo, sin conexión), el aviso sigue con los datos de ayer.
watch(hoy, () => sesion.cargarPerfil().catch(() => {}));

const suscripcion = computed(() => sesion.negocio?.suscripcion);
const aviso = computed(() =>
  suscripcion.value && puede(sesion.rol, 'verSuscripcion')
    ? avisoDeSuscripcion(suscripcion.value, hoy.value)
    : null,
);

// El aviso que se ocultó, como "estado:día": vuelve al día siguiente o si cambia el estado.
const ocultoHoy = useLocalStorage('zenda:aviso-del-plan-oculto', '');
const claveDeHoy = computed(() => `${suscripcion.value?.estado}:${hoy.value}`);
const visible = computed(
  () => aviso.value && !(aviso.value.cerrable && ocultoHoy.value === claveDeHoy.value),
);

/** @param {boolean} abierto */
function alCerrar(abierto) {
  if (!abierto) ocultoHoy.value = claveDeHoy.value;
}

const acciones = computed(() => {
  if (!aviso.value || !suscripcion.value || !sesion.negocio) return [];
  const color = aviso.value.color;
  if (sesion.rol === 'administrador_zenda') {
    return [
      { label: 'Ver suscripción', icon: 'i-lucide-settings', to: '/admin/configuracion', color },
    ];
  }
  const enPrueba = suscripcion.value.estado === 'prueba';
  return [
    {
      label: enPrueba ? 'Elegir mi plan' : 'Renovar por WhatsApp',
      icon: 'i-lucide-message-circle',
      to: enlaceWhatsAppZenda(sesion.negocio, enPrueba ? 'elegir' : 'renovar'),
      target: '_blank',
      color,
    },
  ];
});
</script>

<template>
  <UAlert
    v-if="visible && aviso"
    :color="aviso.color"
    variant="subtle"
    :icon="aviso.icono"
    :title="aviso.titulo"
    :description="aviso.descripcion"
    :actions="acciones"
    :close="aviso.cerrable ? { 'aria-label': 'Ocultar el aviso por hoy' } : false"
    @update:open="alCerrar"
  />
</template>
