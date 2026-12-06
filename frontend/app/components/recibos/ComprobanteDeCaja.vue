<!--
  Comprobante de un retiro, un egreso (en un restaurante, un gasto) o una apertura del cajón,
  como sale en la impresora térmica. Al imprimirlo, la impresora abre el cajón (si su controlador lo tiene
  activado, ver Configuración): así se saca el efectivo o se da el cambio.
  En un retiro, el papel va con el efectivo a la caja fuerte y lo firma quien lo recibe.
  Siempre negro sobre blanco: es papel, no depende del tema.
-->
<script setup>
const props = defineProps({
  /** El movimiento como lo responde POST /caja/movimientos. */
  movimiento: {
    type: /** @type {import('vue').PropType<import('~/stores/caja.js').MovimientoDeCaja>} */ (
      Object
    ),
    required: true,
  },
  /** La caja donde se hizo (SuperZenda). Un restaurante tiene una sola: no la dice. */
  caja: { type: String, default: '' },
  /** 'restaurante' o 'supermercado': cómo se llama el movimiento en el papel. */
  tipoNegocio: { type: String, default: 'supermercado' },
  /** El negocio: su nombre y su NIT. */
  negocio: {
    type: /** @type {import('vue').PropType<{ nombre: string, nit: string }>} */ (Object),
    required: true,
  },
  /** Ancho del papel en milímetros: "80" o "58". */
  ancho: { type: String, default: '80' },
});

const tipo = computed(() => datosDelMovimiento(props.movimiento.tipo, props.tipoNegocio));
/** Si lo registró quien estaba en la caja, sin que nadie más lo autorizara. */
const loHizoSolo = computed(
  () => props.movimiento.autorizadoPor.id === props.movimiento.hechoPor.id,
);
</script>

<template>
  <article
    class="space-y-2 bg-white font-mono leading-snug text-black"
    :style="estiloDelPapel(ancho)"
  >
    <header class="space-y-0.5 text-center">
      <p class="text-[1.25em] font-bold uppercase">{{ negocio.nombre }}</p>
      <p>NIT {{ negocio.nit }}</p>
    </header>

    <section class="space-y-0.5 border-t border-dashed border-black pt-2">
      <p class="text-center text-[1.2em] font-bold">{{ tipo.enPapel }}</p>
      <p>Fecha: {{ formatearFechaYHora(movimiento.creadoEn) }}</p>
      <p v-if="caja">Caja: {{ caja }}</p>
      <p>Hizo: {{ movimiento.hechoPor.nombre }}</p>
      <p v-if="!loHizoSolo">Autorizó: {{ movimiento.autorizadoPor.nombre }}</p>
      <p v-if="movimiento.motivo">Motivo: {{ movimiento.motivo }}</p>
    </section>

    <section
      v-if="movimiento.monto"
      class="flex justify-between gap-2 border-t border-dashed border-black pt-2 text-[1.2em] font-bold"
    >
      <span>VALOR</span>
      <span>{{ formatearPesos(movimiento.monto) }}</span>
    </section>

    <footer v-if="movimiento.tipo !== 'apertura_cajon'" class="space-y-6 pt-6">
      <p class="border-t border-black pt-1 text-center">
        {{ movimiento.tipo === 'retiro' ? 'Recibe' : 'Firma de quien recibe el pago' }}
      </p>
    </footer>
  </article>
</template>
