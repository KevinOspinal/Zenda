<!--
  El detalle de una compra:
  - Arriba, el proveedor, la factura, cuándo llegó y quién la registró; el total, lo que se debe
    y cuándo vence, con «Pagar» si debe algo.
  - Los productos que llegaron: cuánto, a qué costo y lo que vale cada uno.
  - Los pagos al proveedor (abonos), con el método y quién los registró.
-->
<script setup>
const props = defineProps({
  compraId: { type: String, required: true },
});

const compra = ref(/** @type {any} */ (null));
const estado = ref(/** @type {'cargando' | 'listo' | 'error' | 'no-existe'} */ ('cargando'));

async function cargar() {
  estado.value = 'cargando';
  try {
    compra.value = await useApi().get(`/compras/${props.compraId}`);
    estado.value = 'listo';
  } catch (fallo) {
    const noExiste = fallo instanceof ErrorApi && fallo.codigo === 'COMPRA_NO_ENCONTRADA';
    estado.value = noExiste ? 'no-existe' : 'error';
  }
}
onMounted(cargar);

const pagando = ref(false);
/** @param {any} actualizada La compra con su saldo nuevo. */
function alPagar(actualizada) {
  compra.value = actualizada;
}

const apariencia = computed(() => compra.value && ESTADOS_DE_PAGO[compra.value.estado]);
const debe = computed(() => compra.value && !aDecimal(compra.value.saldo).isZero());
const pagado = computed(() =>
  compra.value ? aDecimal(compra.value.total).minus(compra.value.saldo) : aDecimal(0),
);

/** @param {string} metodo */
const metodoDePago = (metodo) =>
  METODOS_PAGO_PROVEEDOR.find((uno) => uno.value === metodo) ?? METODOS_PAGO_PROVEEDOR[3];
</script>

<template>
  <div v-if="estado === 'cargando'" class="space-y-4" aria-busy="true">
    <USkeleton class="h-40 rounded-xl" />
    <USkeleton class="h-72 rounded-xl" />
  </div>
  <UEmpty
    v-else-if="estado === 'no-existe'"
    icon="i-lucide-search-x"
    title="Esta compra no existe"
    description="Puede que el enlace esté mal. Búscala en la lista de compras."
    :actions="[{ label: 'Ver compras', icon: 'i-lucide-truck', to: '/compras' }]"
  />
  <UEmpty
    v-else-if="estado === 'error'"
    icon="i-lucide-wifi-off"
    title="No pudimos traer la compra"
    :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cargar }]"
  />

  <div v-else class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
    <!-- Lo que llegó. -->
    <section
      class="min-w-0 overflow-hidden rounded-xl bg-default ring-1 ring-default lg:order-1"
      aria-labelledby="productos-de-la-compra"
    >
      <h2
        id="productos-de-la-compra"
        class="border-b border-default px-4 py-3 font-semibold text-highlighted"
      >
        {{ compra.items.length }} {{ compra.items.length === 1 ? 'producto' : 'productos' }}
      </h2>
      <ul class="divide-y divide-default">
        <li
          v-for="item in compra.items"
          :key="item.id"
          class="flex items-center justify-between gap-3 px-4 py-3"
        >
          <div class="min-w-0">
            <p class="truncate font-medium text-highlighted">{{ item.producto.nombre }}</p>
            <p class="cifra text-sm text-muted">
              {{ formatearExistencias(item.cantidad, item.producto.unidad) }} ×
              {{ formatearPesos(item.costoUnitario) }}
            </p>
          </div>
          <span class="cifra shrink-0 font-semibold text-highlighted">
            {{ formatearPesos(item.subtotal) }}
          </span>
        </li>
      </ul>
      <div
        class="flex items-baseline justify-between border-t border-default bg-elevated/50 px-4 py-3"
      >
        <span class="text-muted">Total</span>
        <span class="cifra text-xl font-bold text-highlighted">
          {{ formatearPesos(compra.total) }}
        </span>
      </div>
    </section>

    <!-- La compra y lo que se debe. -->
    <aside class="space-y-4 lg:sticky lg:top-22 lg:order-2">
      <section class="space-y-4 rounded-xl bg-default p-5 ring-1 ring-default">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 class="truncate text-lg font-bold text-highlighted">
              {{ compra.proveedor.nombre }}
            </h2>
            <p v-if="compra.proveedor.nit" class="text-sm text-muted">
              NIT {{ compra.proveedor.nit }}
            </p>
          </div>
          <ChipEstado :apariencia="apariencia" class="shrink-0" />
        </div>

        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt class="text-muted">Factura</dt>
          <dd class="text-right font-medium text-highlighted">
            {{ compra.numeroFactura || 'Sin número' }}
          </dd>
          <dt class="text-muted">Llegó</dt>
          <dd class="text-right text-highlighted">{{ formatearFechaYHora(compra.creadoEn) }}</dd>
          <dt class="text-muted">La registró</dt>
          <dd class="truncate text-right text-highlighted">{{ compra.registradaPor.nombre }}</dd>
          <dt class="text-muted">Pago</dt>
          <dd class="text-right text-highlighted">
            {{ FORMAS_DE_PAGO_COMPRA[compra.formaPago]?.etiqueta }}
          </dd>
          <template v-if="compra.venceEl">
            <dt class="text-muted">Vence</dt>
            <dd class="text-right text-highlighted">{{ formatearDia(compra.venceEl) }}</dd>
          </template>
        </dl>

        <div v-if="debe" class="space-y-3 border-t border-default pt-4">
          <div class="flex items-baseline justify-between gap-3">
            <span class="text-muted">Se debe</span>
            <span
              class="cifra text-2xl font-bold"
              :class="compra.estado === 'vencida' ? 'text-error' : 'text-highlighted'"
            >
              {{ formatearPesos(compra.saldo) }}
            </span>
          </div>
          <p
            class="text-sm font-medium"
            :class="compra.estado === 'vencida' ? 'text-error' : 'text-warning'"
          >
            {{ textoDeVencimiento(compra.diasParaVencer) }}
            <template v-if="!pagado.isZero()">
              · ya se abonaron {{ formatearPesos(pagado) }}
            </template>
          </p>
          <UButton
            block
            size="lg"
            icon="i-lucide-hand-coins"
            label="Pagar al proveedor"
            @click="pagando = true"
          />
        </div>

        <p v-if="compra.notas" class="rounded-lg bg-elevated/60 px-3 py-2 text-sm text-default">
          {{ compra.notas }}
        </p>
      </section>

      <section
        v-if="compra.pagos.length"
        class="rounded-xl bg-default ring-1 ring-default"
        aria-labelledby="pagos-de-la-compra"
      >
        <h2
          id="pagos-de-la-compra"
          class="border-b border-default px-4 py-3 font-semibold text-highlighted"
        >
          Pagos al proveedor
        </h2>
        <ul class="divide-y divide-default">
          <li v-for="pago in compra.pagos" :key="pago.id" class="flex items-start gap-3 px-4 py-3">
            <UIcon
              :name="metodoDePago(pago.metodo).icon"
              class="mt-0.5 size-5 shrink-0 text-muted"
            />
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium text-highlighted">
                {{ metodoDePago(pago.metodo).label }} · {{ formatearFechaCorta(pago.creadoEn) }}
              </p>
              <p class="truncate text-xs text-muted">
                {{ [pago.registradoPor.nombre, pago.nota].filter(Boolean).join(' · ') }}
              </p>
            </div>
            <span class="cifra shrink-0 font-semibold text-highlighted">
              {{ formatearPesos(pago.monto) }}
            </span>
          </li>
        </ul>
      </section>
    </aside>

    <PagarCompra v-model:abierto="pagando" :compra="compra" @pagada="alPagar" />
  </div>
</template>
