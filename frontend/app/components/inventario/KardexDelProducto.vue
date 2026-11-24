<!--
  Kardex de un producto (lo ve la gerencia: lleva costos): cada entrada y salida, de la más
  reciente a la más antigua, con lo que entró o salió, el saldo que dejó, el costo de una unidad,
  quién la hizo y de dónde vino (la compra y su proveedor, la causa de una merma, la nota de un
  conteo). Se abre a un lado de la pantalla (abajo en el celular).
  Los movimientos de antes de SuperZenda no tienen saldo ni costo: se muestra un guion.
-->
<script setup>
const props = defineProps({
  /** Producto del inventario: { id, nombre }. */
  producto: { type: /** @type {import('vue').PropType<any>} */ (Object), default: null },
});

const abierto = defineModel('abierto', { type: Boolean, default: false });
const pantallaGrande = useMediaQuery('(min-width: 640px)');

const kardex = ref(/** @type {any} */ (null));
/** cargando · listo · error */
const estado = ref('cargando');

async function cargar() {
  if (!props.producto) return;
  estado.value = 'cargando';
  try {
    kardex.value = await useApi().get(`/inventario/${props.producto.id}/kardex`);
    estado.value = 'listo';
  } catch {
    estado.value = 'error';
  }
}
watch(
  () => [abierto.value, props.producto?.id],
  ([estaAbierto]) => estaAbierto && cargar(),
  { immediate: true },
);

/** @param {string} cantidad */
const conSigno = (cantidad) =>
  aDecimal(cantidad).greaterThan(0)
    ? `+${formatearCantidad(cantidad)}`
    : formatearCantidad(cantidad);
</script>

<template>
  <USlideover
    v-model:open="abierto"
    :side="pantallaGrande ? 'right' : 'bottom'"
    :title="`Kardex de ${producto?.nombre ?? ''}`"
    description="Cada entrada y salida con el saldo que dejó y su costo."
    :ui="{ content: pantallaGrande ? 'sm:max-w-lg' : 'max-h-[88dvh]' }"
  >
    <template #body>
      <div v-if="estado === 'cargando'" class="space-y-2">
        <USkeleton v-for="n in 6" :key="n" class="h-16 rounded-lg" />
      </div>
      <UEmpty
        v-else-if="estado === 'error'"
        icon="i-lucide-wifi-off"
        title="No pudimos traer el kardex"
        :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cargar }]"
      />
      <template v-else-if="kardex">
        <dl class="mb-4 grid grid-cols-2 gap-2">
          <div class="rounded-lg bg-elevated/60 p-3">
            <dt class="text-xs text-muted">Existencias</dt>
            <dd class="cifra text-lg font-bold text-highlighted">
              {{ formatearExistencias(kardex.producto.stock, kardex.producto.unidad) }}
            </dd>
          </div>
          <div class="rounded-lg bg-elevated/60 p-3">
            <dt class="text-xs text-muted">Último costo</dt>
            <dd class="cifra text-lg font-bold text-highlighted">
              {{ kardex.producto.costo ? formatearPesos(kardex.producto.costo) : 'Sin costo' }}
            </dd>
          </div>
        </dl>

        <UEmpty
          v-if="!kardex.movimientos.length"
          icon="i-lucide-list"
          title="Todavía no tiene movimientos"
        />
        <ol v-else class="divide-y divide-default">
          <li
            v-for="movimiento in kardex.movimientos"
            :key="movimiento.id"
            class="flex items-start gap-3 py-3"
          >
            <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-elevated">
              <UIcon
                :name="TIPOS_DEL_KARDEX[movimiento.tipo]?.icono ?? 'i-lucide-circle'"
                class="size-4.5 text-muted"
              />
            </span>
            <div class="min-w-0 flex-1">
              <p class="font-medium text-highlighted">
                {{ TIPOS_DEL_KARDEX[movimiento.tipo]?.etiqueta ?? movimiento.tipo }}
                <span class="text-sm font-normal text-muted">
                  · {{ fechaRelativa(movimiento.fecha) }}
                </span>
              </p>
              <p class="truncate text-sm text-muted">
                {{
                  [origenDelMovimiento(movimiento), movimiento.usuario?.nombre]
                    .filter(Boolean)
                    .join(' · ') || '—'
                }}
              </p>
            </div>
            <div class="cifra shrink-0 text-right">
              <p
                class="font-semibold"
                :class="aDecimal(movimiento.cantidad).isNegative() ? 'text-error' : 'text-success'"
              >
                {{ conSigno(movimiento.cantidad) }}
              </p>
              <p class="text-xs text-muted">
                Saldo {{ movimiento.saldo === null ? '—' : formatearCantidad(movimiento.saldo) }}
                <template v-if="movimiento.costoUnitario">
                  · {{ formatearPesos(movimiento.costoUnitario) }} c/u
                </template>
              </p>
            </div>
          </li>
        </ol>
        <p v-if="kardex.movimientos.length >= 300" class="mt-3 text-center text-xs text-muted">
          Se ven los 300 movimientos más recientes.
        </p>
      </template>
    </template>
  </USlideover>
</template>
