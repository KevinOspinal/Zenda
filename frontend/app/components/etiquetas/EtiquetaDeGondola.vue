<!--
  Una etiqueta de góndola (66 × 38 mm), como sale en el papel. Siempre en blanco y negro, también
  en el tema oscuro: es papel y se lee en cualquier impresora.
  - Arriba, el nombre y la marca. Si tiene promoción: una franja negra con la promoción y lo que
    se ahorra, y un marco grueso para que resalte en el estante.
  - En el centro, el precio grande (el "$" pequeño, "/kg" en lo que se pesa) y el de antes
    tachado si la promoción lo baja.
  - Abajo, separado por una línea: el código para escanear, el precio por gramo o mililitro y
    la fecha en que se imprimió (para saber si la etiqueta está vieja).
-->
<script setup>
const props = defineProps({
  datos: {
    type: /** @type {import('vue').PropType<import('~/utils/etiquetas.js').DatosDeEtiqueta>} */ (
      Object
    ),
    required: true,
  },
  conCodigo: { type: Boolean, default: true },
  /** La fecha de impresión, ya escrita ("24/11/2026"). */
  fecha: { type: String, default: '' },
});

/** El precio sin el "$", que va aparte y más pequeño. */
const cifra = computed(() => props.datos.precio.replace(/^\$\s*/u, ''));
/** Entre más larga la cifra, más pequeña la letra, para que quepa siempre en una línea. */
const tamanoDelPrecio = computed(() => {
  if (cifra.value.length <= 6) return 'text-[10.5mm]';
  if (cifra.value.length === 7) return 'text-[9mm]';
  return 'text-[7.5mm]';
});
const textoDelCodigo = computed(() => (props.datos.esPlu ? `PLU ${props.datos.codigo}` : ''));
</script>

<template>
  <article
    class="flex size-full flex-col overflow-hidden bg-white text-black"
    :class="datos.promocion ? 'border-[0.5mm] border-black' : ''"
  >
    <div
      v-if="datos.promocion"
      class="flex h-[4.6mm] shrink-0 items-center justify-between gap-[2mm] bg-black px-[2.2mm] text-white"
    >
      <span class="truncate text-[2.8mm] font-extrabold tracking-[0.04em] uppercase">
        {{ datos.promocion.texto }}
      </span>
      <span v-if="datos.ahorro" class="shrink-0 text-[2.3mm] font-bold">
        Ahorra {{ datos.ahorro }}
      </span>
    </div>

    <div class="flex min-h-0 flex-1 flex-col px-[2.4mm] pt-[1.5mm] pb-[1.3mm]">
      <p class="line-clamp-2 text-[3.2mm] leading-[1.12] font-bold">{{ datos.nombre }}</p>
      <p
        v-if="datos.marca"
        class="mt-[0.3mm] truncate text-[2.1mm] font-semibold tracking-[0.08em] uppercase"
      >
        {{ datos.marca }}
      </p>

      <div class="mt-auto flex items-end justify-between gap-[2mm] pt-[0.8mm]">
        <p v-if="datos.antes" class="min-w-0 pb-[0.8mm] text-[2.4mm] leading-tight">
          Antes<br />
          <span class="font-semibold line-through decoration-[0.25mm]">{{ datos.antes }}</span>
        </p>
        <p
          class="ml-auto flex items-start leading-[0.82] font-extrabold tracking-[-0.03em] whitespace-nowrap"
        >
          <span class="mt-[0.4mm] mr-[0.6mm] text-[4.4mm]">$</span>
          <span :class="tamanoDelPrecio" class="tabular-nums">{{ cifra }}</span>
          <span
            v-if="datos.porUnidad"
            class="ml-[0.6mm] self-end text-[3.2mm] font-bold tracking-normal"
          >
            {{ datos.porUnidad.replace(' ', '') }}
          </span>
        </p>
      </div>

      <div
        class="mt-[1.1mm] flex items-end justify-between gap-[2mm] border-t-[0.2mm] border-black pt-[0.9mm]"
      >
        <CodigoDeBarras
          v-if="conCodigo && datos.codigo"
          :codigo="datos.codigo"
          :texto="textoDelCodigo"
          :alto="4.5"
          :ancho-maximo="33"
        />
        <span v-else-if="textoDelCodigo" class="text-[2.6mm] font-bold">{{ textoDelCodigo }}</span>
        <div class="ml-auto shrink-0 text-right text-[2.1mm] leading-[1.3]">
          <p v-if="datos.precioPorMedida" class="font-semibold">{{ datos.precioPorMedida }}</p>
          <p v-if="fecha">{{ fecha }}</p>
        </div>
      </div>
    </div>
  </article>
</template>
