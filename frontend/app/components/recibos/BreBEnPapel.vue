<!--
  Cómo pagar por Bre-B, en el papel de la precuenta y del recibo de venta: arriba el código QR
  de cobro del negocio (el que le dio su banco) y, debajo, "Paga con Bre-B" con la llave y cómo
  hacerlo. Solo se pone si el negocio tiene Bre-B configurado (ver tieneCobroBreB); si tiene la
  llave pero no el QR, sale solo la llave.
  Siempre negro sobre blanco: es papel, no depende del tema.
-->
<script setup>
defineProps({
  /** Negocio como lo entrega GET /negocios/actual (con qrBreB y llaveBreB). */
  negocio: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
  /** Ancho del papel en milímetros: "80" o "58" (el QR se ajusta al rollo). */
  ancho: { type: String, default: '80' },
});
</script>

<template>
  <section
    class="space-y-1 border-t border-dashed border-black pt-2 text-center"
    data-bloque="bre-b"
  >
    <CodigoQr
      v-if="negocio.qrBreB"
      :contenido="negocio.qrBreB"
      etiqueta="QR para pagar con Bre-B"
      class="mx-auto"
      :class="ancho === '58' ? 'w-[30mm]' : 'w-[36mm]'"
    />
    <p class="font-bold">PAGA CON BRE-B</p>
    <p v-if="negocio.llaveBreB">
      Llave: <span class="font-bold">{{ negocio.llaveBreB }}</span>
    </p>
    <p>Desde la app de tu banco. Muestra el comprobante al pagar.</p>
  </section>
</template>
