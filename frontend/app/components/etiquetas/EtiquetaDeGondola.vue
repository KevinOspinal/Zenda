<!--
  Una etiqueta de góndola de 64 × 36 mm, como sale en el papel: la promoción arriba en una franja
  negra (se lee en cualquier impresora), el nombre y la marca, el precio en grande (tachado el de
  antes si la promoción lo baja), el precio por gramo o mililitro y el código para escanear.
  Siempre en blanco y negro, también en el tema oscuro: es papel.
-->
<script setup>
defineProps({
  datos: {
    type: /** @type {import('vue').PropType<import('~/utils/etiquetas.js').DatosDeEtiqueta>} */ (
      Object
    ),
    required: true,
  },
  conCodigo: { type: Boolean, default: true },
});
</script>

<template>
  <article
    class="etiqueta-gondola flex h-[36mm] w-[64mm] flex-col overflow-hidden border border-dashed border-[#9ca3af] bg-white text-black"
  >
    <p
      v-if="datos.promocion"
      class="truncate bg-black px-[2mm] py-[0.6mm] text-[2.6mm] font-bold tracking-wide text-white uppercase"
    >
      {{ datos.promocion.texto }}
    </p>
    <div class="flex min-h-0 flex-1 flex-col px-[2.5mm] pt-[1.5mm] pb-[1mm]">
      <p class="line-clamp-2 text-[3.1mm] leading-[1.15] font-bold">{{ datos.nombre }}</p>
      <p v-if="datos.marca" class="truncate text-[2.4mm] text-[#374151]">{{ datos.marca }}</p>
      <div class="mt-auto flex items-end justify-between gap-[2mm]">
        <div class="min-w-0 shrink">
          <CodigoDeBarras v-if="conCodigo && datos.codigo" :codigo="datos.codigo" :alto="6" />
        </div>
        <div class="shrink-0 text-right leading-none">
          <p v-if="datos.antes" class="text-[2.6mm]">
            Antes <span class="line-through">{{ datos.antes }}</span>
          </p>
          <p class="text-[7mm] font-extrabold tracking-tight whitespace-nowrap">
            {{ datos.precio
            }}<span v-if="datos.porUnidad" class="text-[3mm] font-bold">
              {{ datos.porUnidad }}</span
            >
          </p>
          <p v-if="datos.precioPorMedida" class="mt-[0.6mm] text-[2.2mm] text-[#374151]">
            {{ datos.precioPorMedida }}
          </p>
        </div>
      </div>
    </div>
  </article>
</template>
