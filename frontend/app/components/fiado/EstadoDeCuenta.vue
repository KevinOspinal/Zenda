<!--
  El estado de cuenta de fiado de un cliente (GET /fiado/:clienteId): lo que debe, su cupo y lo
  que le queda; la gerencia cambia el cupo aquí mismo (CambiarCupo). Abajo, los movimientos del
  más reciente al más antiguo: compras fiadas (con su venta), abonos (con el método) y ventas
  anuladas, cada uno con el saldo que dejó y quién lo registró.
-->
<script setup>
const props = defineProps({
  clienteId: { type: String, required: true },
});

const emit = defineEmits({
  /** El cupo cambió: la lista se pone al día. @param {any} _cuenta */
  cambio: (_cuenta) => true,
});

const sesion = useSesionStore();
const puedeCambiarCupo = computed(() => puede(sesion.rol, 'cambiarCupoFiado'));

const estado = ref(/** @type {'cargando' | 'error' | 'listo'} */ ('cargando'));
const error = ref('');
const cuenta = ref(/** @type {import('~/utils/fiado.js').CuentaDeFiado | null} */ (null));
const movimientos = ref(/** @type {any[]} */ ([]));
const cambiandoCupo = ref(false);

async function cargar() {
  estado.value = 'cargando';
  try {
    const respuesta = await useApi().get(`/fiado/${props.clienteId}`);
    cuenta.value = respuesta.cliente;
    movimientos.value = respuesta.movimientos;
    // Sin cupo todavía: la gerencia viene a dárselo.
    cambiandoCupo.value = puedeCambiarCupo.value && respuesta.cliente.cupoFiado === null;
    estado.value = 'listo';
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    estado.value = 'error';
  }
}
cargar();

/** @param {any} actualizada */
function alGuardarCupo(actualizada) {
  cuenta.value = actualizada;
  cambiandoCupo.value = false;
  emit('cambio', actualizada);
}

/**
 * Qué fue: "Compra fiada · Venta #1288".
 * @param {any} movimiento
 */
function titulo(movimiento) {
  const tipo = TIPOS_MOVIMIENTO_FIADO[movimiento.tipo]?.etiqueta ?? movimiento.tipo;
  return movimiento.pedido ? `${tipo} · Venta #${movimiento.pedido.numero}` : tipo;
}

/**
 * Cuándo, cómo y quién: "ayer 12:23 p. m. · Efectivo · Camilo".
 * @param {any} movimiento
 */
function detalle(movimiento) {
  const partes = [fechaRelativa(movimiento.creadoEn)];
  if (movimiento.metodo) {
    partes.push(
      METODOS_PAGO[/** @type {keyof typeof METODOS_PAGO} */ (movimiento.metodo)].etiqueta,
    );
  }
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
    <div class="grid grid-cols-3 gap-3 rounded-xl bg-elevated/60 p-4 ring-1 ring-default">
      <div>
        <p class="text-sm text-muted">Debe</p>
        <p class="cifra text-xl font-bold text-highlighted">
          {{ formatearPesos(cuenta.saldoFiado) }}
        </p>
      </div>
      <div>
        <p class="text-sm text-muted">Cupo</p>
        <p class="cifra text-xl font-semibold text-highlighted">
          {{ cuenta.cupoFiado === null ? 'Sin cupo' : formatearPesos(cuenta.cupoFiado) }}
        </p>
      </div>
      <div>
        <p class="text-sm text-muted">Le queda</p>
        <p class="cifra text-xl font-semibold text-highlighted">
          {{ cuenta.disponible === null ? '—' : formatearPesos(cuenta.disponible) }}
        </p>
      </div>
    </div>

    <template v-if="puedeCambiarCupo">
      <CambiarCupo
        v-if="cambiandoCupo"
        :cuenta="cuenta"
        @guardado="alGuardarCupo"
        @cancelar="cambiandoCupo = false"
      />
      <UButton
        v-else
        color="neutral"
        variant="outline"
        icon="i-lucide-pencil"
        :label="cuenta.cupoFiado === null ? 'Darle cupo de fiado' : 'Cambiar el cupo'"
        @click="cambiandoCupo = true"
      />
    </template>
    <p v-else class="text-sm text-muted">
      El cupo lo cambia la gerencia. El abono se recibe en la caja.
    </p>

    <section aria-labelledby="movimientos-del-fiado">
      <h3 id="movimientos-del-fiado" class="mb-2 font-semibold text-highlighted">Movimientos</h3>
      <UEmpty
        v-if="!movimientos.length"
        icon="i-lucide-notebook"
        title="Sin movimientos"
        description="Aquí aparecen las compras fiadas y los abonos."
        class="rounded-xl ring-1 ring-default"
      />
      <ul v-else class="divide-y divide-default overflow-hidden rounded-xl ring-1 ring-default">
        <li
          v-for="movimiento in movimientos"
          :key="movimiento.id"
          class="flex items-center gap-3 px-4 py-3"
        >
          <UIcon
            :name="TIPOS_MOVIMIENTO_FIADO[movimiento.tipo]?.icono ?? 'i-lucide-circle'"
            class="size-5 shrink-0 text-muted"
          />
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium text-highlighted">{{ titulo(movimiento) }}</p>
            <p class="truncate text-sm text-muted">{{ detalle(movimiento) }}</p>
            <p v-if="movimiento.nota" class="truncate text-sm text-muted">{{ movimiento.nota }}</p>
          </div>
          <div class="shrink-0 text-right">
            <p
              class="cifra font-semibold"
              :class="aDecimal(movimiento.monto).isNegative() ? 'text-success' : 'text-highlighted'"
            >
              {{ aDecimal(movimiento.monto).isNegative() ? '−' : '+' }}
              {{ formatearPesos(aDecimal(movimiento.monto).abs()) }}
            </p>
            <p class="cifra text-sm text-muted">Debe {{ formatearPesos(movimiento.saldo) }}</p>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>
