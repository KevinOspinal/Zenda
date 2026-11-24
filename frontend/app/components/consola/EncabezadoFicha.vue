<!--
  Encabezado de la ficha de un negocio en la consola: su nombre, su NIT, su ciudad, cómo factura
  y desde cuándo es cliente de Zenda, con su tipo (Zenda o SuperZenda). Su estado lo dice el
  plan, justo debajo.
-->
<script setup>
const props = defineProps({
  /** La ficha de GET /plataforma/negocios/:id. */
  negocio: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
});

const datos = computed(() =>
  [
    { icono: 'i-lucide-hash', texto: `NIT ${props.negocio.nit}` },
    props.negocio.ciudad && { icono: 'i-lucide-map-pin', texto: props.negocio.ciudad },
    {
      icono: 'i-lucide-receipt-text',
      texto:
        NOMBRES_REGIMEN[
          /** @type {import('~/utils/impuestos.js').RegimenImpuesto} */ (
            props.negocio.regimenImpuesto
          )
        ] ?? '',
    },
    {
      icono: 'i-lucide-calendar-plus',
      texto: `Cliente desde ${formatearMesYAnio(props.negocio.creadoEn)}`,
    },
  ].filter((dato) => dato && dato.texto),
);
</script>

<template>
  <section class="rounded-xl bg-default p-5 ring-1 ring-default">
    <div class="flex min-w-0 items-center gap-4">
      <AvatarIniciales :nombre="negocio.nombre" :tono="tonoDeTexto(negocio.id)" tamano="lg" />
      <div class="min-w-0 space-y-1.5">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 class="text-2xl font-bold tracking-tight text-pretty text-highlighted">
            {{ negocio.nombre }}
          </h2>
          <SelloDelNicho :tipo="negocio.tipoNegocio" />
        </div>
        <ul class="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <li v-for="dato in datos" :key="dato.icono" class="flex items-center gap-1.5">
            <UIcon :name="dato.icono" class="size-4 shrink-0" />
            {{ dato.texto }}
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
