<!--
  Lo que quedó después de registrar una compra: el total, si quedó pagada o por pagar, lo que no
  sumó existencias y, sobre todo, los productos cuyo costo cambió. De cada uno se ve cuánto se
  gana con el precio de hoy y un precio sugerido para el margen deseado; el precio se cambia ahí
  mismo (PATCH /productos/:id, queda en la auditoría como cambio de precio).
-->
<script setup>
const props = defineProps({
  /** Lo que respondió POST /compras: { compra, sinInventario, costosCambiados, repetida }. */
  resultado: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
});
const emit = defineEmits({ otra: () => true });
const toast = useToast();

/** Margen deseado para sugerir los precios; se recuerda en el equipo. */
const margenDeseado = useLocalStorage('zenda:margen-deseado', MARGEN_SUGERIDO);

/** El precio que se escribe para cada producto y si ya se cambió. */
const precios = reactive(/** @type {Record<string, string>} */ ({}));
const cambiados = reactive(/** @type {Record<string, string>} */ ({}));
const guardandoId = ref('');

/** @param {any} costo */
const sugerido = (costo) => precioSugerido(costo.costoNuevo, margenDeseado.value);
/** @param {any} costo */
function precioEscrito(costo) {
  return precios[costo.productoId] ?? sugerido(costo) ?? '';
}

/** El precio de venta que tiene ahora (el nuevo, si ya se cambió). @param {any} costo */
const precioActual = (costo) => cambiados[costo.productoId] ?? costo.precio;
/** Lo que se gana con el precio actual y el costo nuevo. @param {any} costo */
const gananciaActual = (costo) => gananciaDelProducto(precioActual(costo), costo.costoNuevo);
/** Se puede cambiar: el precio escrito es válido y distinto del de hoy. @param {any} costo */
function sePuedeCambiar(costo) {
  const precio = precioEscrito(costo);
  return esMontoValido(precio) && !aDecimal(precio).equals(aDecimal(costo.precio));
}

/** @param {any} costo */
async function cambiarPrecio(costo) {
  const precio = precioEscrito(costo);
  if (!sePuedeCambiar(costo)) return;
  guardandoId.value = costo.productoId;
  try {
    await useApi().patch(`/productos/${costo.productoId}`, { precio });
    cambiados[costo.productoId] = precio;
    toast.add({
      title: `${costo.nombre}: ahora a ${formatearPesos(precio)}`,
      icon: 'i-lucide-circle-check',
      color: 'success',
    });
  } catch (fallo) {
    toast.add({
      title: fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO,
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
  } finally {
    guardandoId.value = '';
  }
}

const compra = computed(() => props.resultado.compra);
</script>

<template>
  <div class="mx-auto max-w-3xl space-y-6">
    <div class="flex items-start gap-4 rounded-2xl bg-success/10 p-5 ring-1 ring-success/30">
      <span class="grid size-12 shrink-0 place-items-center rounded-full bg-success text-inverted">
        <UIcon name="i-lucide-check" class="size-7" />
      </span>
      <div class="min-w-0 flex-1">
        <h2 class="text-xl font-bold text-highlighted">
          {{ resultado.repetida ? 'Esta compra ya estaba registrada' : 'Compra registrada' }}
        </h2>
        <p class="text-muted">
          {{ compra.proveedor.nombre }}
          <template v-if="compra.numeroFactura"> · Factura {{ compra.numeroFactura }}</template>
          · {{ compra.items.length }} {{ compra.items.length === 1 ? 'producto' : 'productos' }}
        </p>
        <p class="cifra mt-2 text-2xl font-bold text-highlighted">
          {{ formatearPesos(compra.total) }}
        </p>
        <p class="text-sm" :class="compra.estado === 'pagada' ? 'text-muted' : 'text-warning'">
          {{
            compra.estado === 'pagada'
              ? 'De contado: queda pagada.'
              : `A crédito: ${textoDeVencimiento(compra.diasParaVencer).toLowerCase()}.`
          }}
        </p>
      </div>
    </div>

    <UAlert
      v-if="resultado.sinInventario.length"
      color="warning"
      variant="subtle"
      icon="i-lucide-info"
      title="Estos productos no controlan inventario: no se sumaron existencias"
      :description="resultado.sinInventario.map((producto) => producto.nombre).join(', ')"
    />

    <section v-if="resultado.costosCambiados.length" class="space-y-3">
      <header class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 class="text-lg font-semibold text-highlighted">Revisa los precios</h3>
          <p class="text-sm text-muted">
            Estos productos cambiaron de costo. El precio sugerido deja el margen que elijas.
          </p>
        </div>
        <UFormField label="Margen deseado" :ui="{ root: 'w-36' }">
          <UInputNumber v-model="margenDeseado" :min="0" :max="90" :step="1" size="lg" />
        </UFormField>
      </header>

      <ul class="divide-y divide-default overflow-hidden rounded-xl bg-default ring-1 ring-default">
        <li
          v-for="costo in resultado.costosCambiados"
          :key="costo.productoId"
          class="flex flex-wrap items-center gap-3 px-4 py-3"
        >
          <div class="min-w-0 flex-1 basis-56">
            <p class="truncate font-semibold text-highlighted">{{ costo.nombre }}</p>
            <p class="cifra text-sm text-muted">
              Costo
              <template v-if="costo.costoAnterior">
                {{ formatearPesos(costo.costoAnterior) }} →
              </template>
              <span class="font-medium text-highlighted">{{
                formatearPesos(costo.costoNuevo)
              }}</span>
              · Precio {{ formatearPesos(precioActual(costo)) }}
              <span
                v-if="gananciaActual(costo)"
                :class="gananciaActual(costo)?.ganancia.isNegative() && 'font-semibold text-error'"
              >
                ({{ gananciaActual(costo)?.ganancia.isNegative() ? 'pierde' : 'gana' }}
                {{ formatearPorcentaje(gananciaActual(costo)?.porcentaje.abs() ?? 0) }})
              </span>
            </p>
          </div>
          <div v-if="!cambiados[costo.productoId]" class="flex items-center gap-2">
            <div class="w-36">
              <CampoDinero
                :model-value="precioEscrito(costo)"
                size="lg"
                :con-formato="false"
                :etiqueta="`Precio nuevo de ${costo.nombre}`"
                @update:model-value="(valor) => (precios[costo.productoId] = valor)"
              />
            </div>
            <UButton
              size="lg"
              icon="i-lucide-tag"
              label="Cambiar"
              :loading="guardandoId === costo.productoId"
              :disabled="!sePuedeCambiar(costo)"
              @click="cambiarPrecio(costo)"
            />
          </div>
          <ChipEstado
            v-else
            :apariencia="{ etiqueta: 'Precio cambiado', color: 'success', icono: 'i-lucide-check' }"
          />
        </li>
      </ul>
    </section>

    <div class="flex flex-wrap justify-end gap-2">
      <UButton
        :to="`/compras/${compra.id}`"
        color="neutral"
        variant="ghost"
        size="lg"
        icon="i-lucide-receipt-text"
        label="Ver la compra"
      />
      <UButton color="neutral" variant="outline" size="lg" to="/compras" label="Ir a Compras" />
      <UButton size="lg" icon="i-lucide-plus" label="Registrar otra" @click="emit('otra')" />
    </div>
  </div>
</template>
