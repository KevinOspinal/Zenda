<!--
  Los puntos de un cliente (GET /puntos/:clienteId): cuántos tiene y lo que valen al pagar, y su
  historial del más reciente al más antiguo: compras que le dieron puntos, pagos con puntos y
  ventas anuladas, cada uno con los puntos que le quedaron y quién cobró.
-->
<script setup>
const props = defineProps({
  clienteId: { type: String, required: true },
});

const estado = ref(/** @type {'cargando' | 'error' | 'listo'} */ ('cargando'));
const error = ref('');
const cuenta = ref(/** @type {import('~/utils/puntos.js').ClienteConPuntos | null} */ (null));
const movimientos = ref(/** @type {any[]} */ ([]));

async function cargar() {
  estado.value = 'cargando';
  try {
    const respuesta = await useApi().get(`/puntos/${props.clienteId}`);
    cuenta.value = respuesta.cliente;
    movimientos.value = respuesta.movimientos;
    estado.value = 'listo';
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    estado.value = 'error';
  }
}
cargar();

/**
 * Qué fue: "Ganó con una compra · Venta #1288".
 * @param {any} movimiento
 */
function titulo(movimiento) {
  const tipo =
    TIPOS_MOVIMIENTO_PUNTOS[/** @type {keyof typeof TIPOS_MOVIMIENTO_PUNTOS} */ (movimiento.tipo)]
      ?.etiqueta ?? movimiento.tipo;
  return movimiento.pedido ? `${tipo} · Venta #${movimiento.pedido.numero}` : tipo;
}

/**
 * Cuándo y quién: "ayer 12:23 p. m. · Camilo".
 * @param {any} movimiento
 */
function detalle(movimiento) {
  const partes = [fechaRelativa(movimiento.creadoEn)];
  if (movimiento.usuario) partes.push(movimiento.usuario.nombre);
  return partes.join(' · ');
}
</script>

<template>
  <div v-if="estado === 'cargando'" class="space-y-3" aria-busy="true">
    <USkeleton class="h-24 rounded-xl" />
    <USkeleton v-for="n in 4" :key="n" class="h-12 rounded-lg" />
  </div>

  <UAlert
    v-else-if="estado === 'error'"
    color="error"
    variant="subtle"
    icon="i-lucide-circle-alert"
    :title="error"
    :actions="[{ label: 'Reintentar', color: 'neutral', variant: 'outline', onClick: cargar }]"
  />

  <div v-else-if="cuenta" class="space-y-5">
    <div class="grid grid-cols-2 gap-3 rounded-xl bg-warning/10 p-4 ring-1 ring-default">
      <div>
        <p class="text-sm text-muted">Tiene</p>
        <p class="cifra text-xl font-bold text-highlighted">{{ formatearPuntos(cuenta.puntos) }}</p>
      </div>
      <div>
        <p class="text-sm text-muted">Valen al pagar</p>
        <p class="cifra text-xl font-semibold text-highlighted">
          {{ cuenta.valorEnPesos === null ? '—' : formatearPesos(cuenta.valorEnPesos) }}
        </p>
      </div>
    </div>

    <section aria-labelledby="historial-de-puntos">
      <h3 id="historial-de-puntos" class="mb-2 font-semibold text-highlighted">Historial</h3>
      <UEmpty
        v-if="!movimientos.length"
        icon="i-lucide-star"
        title="Sin movimientos"
        description="Aquí aparecen las compras que le dan puntos y los pagos con puntos."
        class="rounded-xl ring-1 ring-default"
      />
      <ul v-else class="divide-y divide-default overflow-hidden rounded-xl ring-1 ring-default">
        <li
          v-for="movimiento in movimientos"
          :key="movimiento.id"
          class="flex items-center gap-3 px-4 py-3"
        >
          <UIcon
            :name="
              TIPOS_MOVIMIENTO_PUNTOS[
                /** @type {keyof typeof TIPOS_MOVIMIENTO_PUNTOS} */ (movimiento.tipo)
              ]?.icono ?? 'i-lucide-circle'
            "
            class="size-5 shrink-0 text-muted"
          />
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium text-highlighted">{{ titulo(movimiento) }}</p>
            <p class="truncate text-sm text-muted">{{ detalle(movimiento) }}</p>
          </div>
          <div class="shrink-0 text-right">
            <p
              class="cifra font-semibold"
              :class="movimiento.puntos < 0 ? 'text-highlighted' : 'text-success'"
            >
              {{ movimiento.puntos < 0 ? '−' : '+' }}{{ Math.abs(movimiento.puntos) }}
            </p>
            <p class="cifra text-sm text-muted">Quedó con {{ movimiento.saldo }}</p>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
