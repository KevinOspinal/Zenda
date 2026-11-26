<!--
  Comprobante de una devolución de SuperZenda, como sale en la impresora térmica: el negocio,
  el número, la venta de donde salen los productos, qué se devolvió y cuánto, y cómo se le
  devolvió al cliente (efectivo, puntos o saldo a favor de un cambio).
  Al imprimirse, la impresora abre el cajón (si su controlador lo tiene activado): así se saca
  el efectivo. El cliente firma que lo recibió.
  Siempre negro sobre blanco: es papel, no depende del tema.
-->
<script setup>
const props = defineProps({
  /** La devolución como la responden POST /devoluciones y GET /devoluciones/:id. */
  devolucion: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
  /** Es una reimpresión: sale marcada como copia. */
  copia: { type: Boolean, default: false },
  /** Ancho del papel en milímetros: "80" o "58". */
  ancho: { type: String, default: '80' },
});

const encabezado = computed(() => props.devolucion.encabezado ?? {});
const enPuntos = computed(() =>
  aDecimal(props.devolucion.valor).minus(aDecimal(props.devolucion.efectivo)),
);
const recibo = computed(() => props.devolucion.pedido?.recibo?.numero ?? null);
</script>

<template>
  <article
    class="space-y-2 bg-white font-mono leading-snug text-black"
    :style="estiloDelPapel(ancho)"
  >
    <header class="space-y-0.5 text-center">
      <p class="text-[1.25em] font-bold uppercase">{{ encabezado.nombre }}</p>
      <p>NIT {{ encabezado.nit }}</p>
      <p v-if="encabezado.direccion">{{ encabezado.direccion }}</p>
      <p v-if="encabezado.ciudad">{{ encabezado.ciudad }}</p>
      <p v-if="encabezado.telefono">Tel. {{ encabezado.telefono }}</p>
    </header>

    <section class="space-y-0.5 border-t border-dashed border-black pt-2">
      <p class="text-center font-bold">
        {{ devolucion.esCambio ? 'CAMBIO' : 'DEVOLUCIÓN' }} No.
        {{ numeroDeDevolucion(devolucion.numero) }}
      </p>
      <p v-if="copia" class="text-center font-bold">*** COPIA ***</p>
      <p>Fecha: {{ formatearFechaYHora(devolucion.creadoEn) }}</p>
      <p v-if="devolucion.turno?.caja?.nombre">Caja: {{ devolucion.turno.caja.nombre }}</p>
      <p v-if="recibo">
        Venta: recibo No. {{ numeroDeRecibo(recibo) }}
        <template v-if="devolucion.pedido?.cerradoEn">
          del {{ formatearFechaCorta(devolucion.pedido.cerradoEn) }}
        </template>
      </p>
      <p v-if="devolucion.pedido?.cliente">Cliente: {{ devolucion.pedido.cliente.nombre }}</p>
      <p>Hizo: {{ devolucion.hechaPor.nombre }}</p>
      <p v-if="devolucion.autorizadaPor">Autorizó: {{ devolucion.autorizadaPor.nombre }}</p>
      <p>Motivo: {{ devolucion.motivo }}</p>
    </section>

    <section class="space-y-1 border-t border-dashed border-black pt-2">
      <div v-for="item in devolucion.items" :key="item.id">
        <p class="flex justify-between gap-2">
          <span>{{ formatearCantidad(item.cantidad) }} x {{ item.producto.nombre }}</span>
          <span class="shrink-0">{{ formatearPesos(item.valor) }}</span>
        </p>
        <p v-if="item.danado" class="ps-3">Llegó dañado</p>
      </div>
    </section>

    <section class="space-y-0.5 border-t border-dashed border-black pt-2">
      <p class="flex justify-between gap-2 text-[1.2em] font-bold">
        <span>TOTAL DEVUELTO</span>
        <span>{{ formatearPesos(devolucion.valor) }}</span>
      </p>
      <p v-if="aDecimal(devolucion.efectivo).greaterThan(0)" class="flex justify-between gap-2">
        <span>{{ devolucion.esCambio ? 'Saldo a favor (cambio)' : 'En efectivo' }}</span>
        <span>{{ formatearPesos(devolucion.efectivo) }}</span>
      </p>
      <p v-if="enPuntos.greaterThan(0)" class="flex justify-between gap-2">
        <span>En puntos ({{ formatearPuntos(devolucion.puntosDevueltos) }})</span>
        <span>{{ formatearPesos(enPuntos) }}</span>
      </p>
      <p v-if="devolucion.puntosQuitados">
        Se descontaron {{ formatearPuntos(devolucion.puntosQuitados) }} ganados con la compra.
      </p>
    </section>

    <footer class="space-y-6 pt-6">
      <p class="border-t border-black pt-1 text-center">Firma del cliente</p>
    </footer>
  </article>
</template>
