<!--
  Los retiros, egresos (en un restaurante, gastos) y aperturas del cajón de un turno, del más
  reciente al más viejo: qué fue, cuánto, la nota, quién lo hizo y quién lo autorizó. Las
  devoluciones (SuperZenda) van en su tarjeta del resumen (ResumenTurno).
  No se reimprimen: el comprobante abre el cajón, y abrirlo sin registrarlo es lo que se evita.
-->
<script setup>
const props = defineProps({
  /** Los movimientos del turno (GET /caja/actual), del más reciente al más viejo. */
  movimientos: {
    type: /** @type {import('vue').PropType<import('~/stores/caja.js').MovimientoDeCaja[]>} */ (
      Array
    ),
    required: true,
  },
  /** Cuántas devoluciones hubo en el turno: su efectivo también salió (va en su tarjeta). */
  devoluciones: { type: Number, default: 0 },
});

const sesion = useSesionStore();
const egreso = computed(() => nombreDelEgreso(sesion.tipoNegocio));
/** @param {import('~/utils/movimientosDeCaja.js').TipoMovimientoCaja} tipo */
const datos = (tipo) => datosDelMovimiento(tipo, sesion.tipoNegocio);

/** Cuántos hubo de cada tipo, en palabras: "1 retiro, 2 egresos y 1 apertura del cajón". */
const cuantos = computed(() => {
  const contar = (/** @type {string} */ tipo) =>
    props.movimientos.filter((movimiento) => movimiento.tipo === tipo).length;
  /** @type {[number, string, string][]} */
  const tipos = [
    [contar('retiro'), 'retiro', 'retiros'],
    [contar('egreso'), egreso.value.uno, egreso.value.varios],
    [contar('apertura_cajon'), 'apertura del cajón', 'aperturas del cajón'],
  ];
  const partes = tipos
    .filter(([cantidad]) => cantidad > 0)
    .map(([cantidad, una, varias]) => `${cantidad} ${cantidad === 1 ? una : varias}`);
  return partes.length > 1
    ? `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`
    : (partes[0] ?? '');
});

/** @param {import('~/stores/caja.js').MovimientoDeCaja} movimiento */
function quienes(movimiento) {
  return movimiento.autorizadoPor.id === movimiento.hechoPor.id
    ? movimiento.hechoPor.nombre
    : `${movimiento.hechoPor.nombre} · autorizó ${movimiento.autorizadoPor.nombre}`;
}
</script>

<template>
  <section class="space-y-4" aria-labelledby="movimientos-titulo">
    <header>
      <h2 id="movimientos-titulo" class="text-lg font-semibold text-highlighted">
        Efectivo que salió del cajón
      </h2>
      <p class="text-sm text-muted">
        {{
          cuantos
            ? `${cuantos} en el turno.`
            : `Retiros, ${egreso.varios} y veces que se abrió el cajón sin vender.`
        }}
      </p>
    </header>

    <p v-if="!movimientos.length" class="rounded-lg bg-elevated p-4 text-center text-sm text-muted">
      {{
        devoluciones
          ? `No hubo retiros ni ${egreso.varios}. Lo de las devoluciones está en su tarjeta, arriba.`
          : 'Aún no ha salido efectivo en este turno.'
      }}
    </p>

    <ul v-else class="divide-y divide-default">
      <li
        v-for="movimiento in movimientos"
        :key="movimiento.id"
        class="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
      >
        <span class="grid size-10 shrink-0 place-items-center rounded-lg bg-elevated">
          <UIcon :name="datos(movimiento.tipo).icono" class="size-5 text-muted" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium text-highlighted">
            {{ datos(movimiento.tipo).etiqueta }}
            <span v-if="movimiento.motivo" class="font-normal text-muted">
              · {{ movimiento.motivo }}
            </span>
          </p>
          <p class="cifra truncate text-xs text-muted">
            {{ formatearHora(movimiento.creadoEn) }} · {{ quienes(movimiento) }}
          </p>
        </div>
        <span v-if="movimiento.monto" class="cifra font-semibold text-highlighted">
          − {{ formatearPesos(movimiento.monto) }}
        </span>
      </li>
    </ul>
  </section>
</template>
