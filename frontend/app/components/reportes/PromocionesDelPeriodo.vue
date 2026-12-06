<!--
  Lo descontado con las promociones en el periodo (GET /reportes/promociones): el total, en
  cuántas cuentas se usó alguna y cada promoción con una barra de un solo tono por lo que
  descontó. Sirve para saber si una promoción (la hora feliz, un 2x1) le sirve al negocio.
  Las ventas de los demás reportes ya traen restado el descuento: esto es el detalle.
  El orden viene del backend: de la que más descontó a la que menos.
-->
<script setup>
const props = defineProps({
  /** El reporte: { total, cuentas, promociones: [{ promocionId, nombre, producto, cuentas, descuento }] }. */
  reporte: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
});

/** Cuántas se muestran. */
const LIMITE = 8;

const promociones = computed(() => props.reporte.promociones.slice(0, LIMITE));

/** Largo de la barra frente a la que más descontó (esa llena la barra). */
const largo = (/** @type {string} */ descuento) => {
  const maximo = promociones.value[0]?.descuento ?? '0';
  return aDecimal(maximo).isZero()
    ? 0
    : aDecimal(descuento).dividedBy(maximo).times(100).toNumber();
};

/** @param {number} cuantas */
const textoCuentas = (cuantas) => (cuantas === 1 ? '1 cuenta' : `${cuantas} cuentas`);
</script>

<template>
  <section class="space-y-4 rounded-xl bg-default p-5 ring-1 ring-default">
    <header>
      <h2 class="text-lg font-semibold text-highlighted">Promociones</h2>
      <p class="text-sm text-muted">
        Se descontaron
        <span class="cifra font-semibold text-highlighted">{{
          formatearPesos(reporte.total)
        }}</span>
        en {{ textoCuentas(reporte.cuentas) }}. Las ventas ya lo traen restado.
      </p>
    </header>

    <ol class="space-y-3" aria-label="Lo descontado con cada promoción">
      <li
        v-for="promocion in promociones"
        :key="`${promocion.promocionId ?? 'borrada'}·${promocion.producto}`"
        class="space-y-1.5"
      >
        <div class="flex items-baseline gap-3">
          <span class="min-w-0 flex-1">
            <span class="block truncate font-medium text-highlighted">{{ promocion.nombre }}</span>
            <span class="text-xs text-muted">
              {{ promocion.producto }} · {{ textoCuentas(promocion.cuentas) }}
            </span>
          </span>
          <span class="cifra font-semibold text-highlighted">
            −{{ formatearPesos(promocion.descuento) }}
          </span>
        </div>
        <!-- Barra: cuadrada en el inicio y redondeada al final, como pide la guía de gráficas. -->
        <div class="h-2.5 rounded-e bg-elevated" aria-hidden="true">
          <div
            class="h-full rounded-e bg-primary"
            :style="{ width: `${largo(promocion.descuento)}%` }"
          />
        </div>
      </li>
    </ol>
  </section>
</template>
