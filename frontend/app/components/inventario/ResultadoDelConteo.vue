<!--
  Lo que dejó un conteo de inventario: cuántos productos se contaron, cuántos coincidieron y
  cuántos faltaron o sobraron; luego, cada diferencia (primero lo que más faltó) con lo que
  decía el sistema y lo que se contó. Las existencias ya quedaron ajustadas.
-->
<script setup>
const props = defineProps({
  /** La respuesta de POST /inventario/conteos: { contados, ajustados, items }. */
  resultado: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
});

const emit = defineEmits({ otro: () => true });

const resumen = computed(() => resumenDelConteo(props.resultado.items));

/**
 * La diferencia con su signo: "+3", "−2", "−0,5".
 * @param {string} diferencia
 */
function conSigno(diferencia) {
  const valor = aDecimal(diferencia);
  return `${valor.isNegative() ? '−' : '+'}${formatearCantidad(valor.abs().toString())}`;
}
</script>

<template>
  <div class="mx-auto max-w-3xl space-y-5">
    <div class="flex items-start gap-4 rounded-xl bg-default p-5 ring-1 ring-default">
      <span class="grid size-12 shrink-0 place-items-center rounded-full bg-success/10">
        <UIcon name="i-lucide-clipboard-check" class="size-6 text-success" />
      </span>
      <div class="min-w-0">
        <h2 class="text-lg font-bold text-highlighted">Conteo registrado</h2>
        <p class="text-muted">
          {{
            resultado.ajustados
              ? `Se ajustaron ${resultado.ajustados} de ${resultado.contados} productos: sus existencias quedaron como las contaste.`
              : `Los ${resultado.contados} productos coincidieron con el sistema. No hubo que ajustar nada.`
          }}
        </p>
      </div>
    </div>

    <div class="grid grid-cols-3 gap-3">
      <TarjetaIndicador
        titulo="Coincidieron"
        icono="i-lucide-circle-check"
        :texto="String(resumen.coincidieron)"
      />
      <TarjetaIndicador
        titulo="Faltaron"
        icono="i-lucide-circle-minus"
        :texto="String(resumen.faltaron)"
      />
      <TarjetaIndicador
        titulo="Sobraron"
        icono="i-lucide-circle-plus"
        :texto="String(resumen.sobraron)"
      />
    </div>

    <section
      v-if="resumen.conDiferencia.length"
      class="overflow-hidden rounded-xl bg-default ring-1 ring-default"
      aria-labelledby="diferencias-del-conteo"
    >
      <h3
        id="diferencias-del-conteo"
        class="border-b border-default px-4 py-3 font-semibold text-highlighted"
      >
        Diferencias
      </h3>
      <ul class="divide-y divide-default">
        <li
          v-for="item in resumen.conDiferencia"
          :key="item.productoId"
          class="flex items-center justify-between gap-3 px-4 py-3"
        >
          <div class="min-w-0">
            <p class="truncate font-medium text-highlighted">{{ item.nombre }}</p>
            <p class="cifra text-sm text-muted">
              Sistema {{ formatearCantidad(item.antes) }} · Contado
              {{ formatearCantidad(item.contado) }}
            </p>
          </div>
          <span
            class="cifra inline-flex shrink-0 items-center gap-1 font-semibold"
            :class="aDecimal(item.diferencia).isNegative() ? 'text-error' : 'text-success'"
          >
            <UIcon
              :name="
                aDecimal(item.diferencia).isNegative() ? 'i-lucide-arrow-down' : 'i-lucide-arrow-up'
              "
              class="size-4"
            />
            {{ conSigno(item.diferencia) }}
            <span class="sr-only">
              {{ aDecimal(item.diferencia).isNegative() ? 'faltaron' : 'sobraron' }}
            </span>
          </span>
        </li>
      </ul>
    </section>

    <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
      <UButton
        to="/admin/inventario"
        color="neutral"
        variant="outline"
        size="lg"
        icon="i-lucide-boxes"
        label="Ver el inventario"
        class="justify-center"
      />
      <UButton
        size="lg"
        icon="i-lucide-scan-barcode"
        label="Contar otra parte"
        class="justify-center"
        @click="emit('otro')"
      />
    </div>
  </div>
</template>
