<!--
  Zona del documento que se imprime (ver useImpresion): el recibo de venta, la precuenta, el
  comprobante de un movimiento de la caja, el de una devolución o las etiquetas de góndola. Al imprimir es lo único que sale en el papel.
  En pantalla se dibuja fuera de la vista (no oculta): así se puede medir su largo antes de
  imprimir y la hoja sale a la medida del recibo, como un tiquete de supermercado. `inert` la
  deja fuera del teclado y de los lectores de pantalla.
  Va directo en el <body> (Teleport): al imprimir, todo lo demás del body se quita del papel
  sin dejar su espacio, que saldría como hojas en blanco detrás del recibo (ver main.css).
-->
<script setup>
const { documento } = useImpresion();
const preferencias = usePreferenciasStore();
</script>

<template>
  <Teleport to="body">
    <div
      v-if="documento"
      class="zona-impresion pointer-events-none fixed top-0 -left-[200mm]"
      aria-hidden="true"
      inert
    >
      <ReciboDeVenta
        v-if="documento.tipo === 'recibo' && documento.pedido?.recibo"
        :pedido="documento.pedido"
        :ancho="preferencias.anchoRecibo"
        :copia="documento.copia"
        :negocio="documento.negocio"
      />
      <PrecuentaDelPedido
        v-else-if="documento.tipo === 'precuenta'"
        :pedido="documento.pedido"
        :negocio="documento.negocio"
        :fecha="documento.fecha"
        :ancho="preferencias.anchoRecibo"
      />
      <HojaDeEtiquetas
        v-else-if="documento.tipo === 'etiquetas'"
        :etiquetas="documento.etiquetas"
        :con-codigo="documento.conCodigo"
      />
      <ComprobanteDeCaja
        v-else-if="documento.tipo === 'movimiento'"
        :movimiento="documento.movimiento"
        :caja="documento.caja"
        :tipo-negocio="documento.tipoNegocio"
        :negocio="documento.negocio"
        :ancho="preferencias.anchoRecibo"
      />
      <ComprobanteDeDevolucion
        v-else-if="documento.tipo === 'devolucion'"
        :devolucion="documento.devolucion"
        :copia="documento.copia"
        :ancho="preferencias.anchoRecibo"
      />
    </div>
  </Teleport>
</template>
