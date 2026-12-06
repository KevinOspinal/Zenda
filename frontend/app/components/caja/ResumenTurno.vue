<!--
  Resumen del turno abierto en tarjetas: lo vendido (en cuántas ventas y el promedio; si hubo
  devoluciones, ya las resta y lo dice), el efectivo que debería haber en el cajón (y de dónde
  sale, menos los retiros y gastos), lo que falta por cobrar y las propinas. Se actualiza en
  vivo.
  En SuperZenda no hay cuentas abiertas ni propinas: en su lugar van los retiros y los egresos
  (y las devoluciones, si hubo), y el efectivo del cajón descuenta lo que salió.
  El promedio y lo que falta por cobrar son ayuda visual: se calculan aquí con Decimal.
-->
<script setup>
const props = defineProps({
  /** Resumen del turno (GET /caja/actual). */
  resumen: {
    type: /** @type {import('vue').PropType<import('~/stores/caja.js').ResumenTurno>} */ (Object),
    required: true,
  },
  /** Efectivo con el que se abrió el turno. */
  montoInicial: { type: String, required: true },
  /** Pedidos abiertos de la caja: de aquí sale cuánto falta por cobrar (no en SuperZenda). */
  porCobrar: { type: /** @type {import('vue').PropType<any[]>} */ (Array), default: () => [] },
});

const sesion = useSesionStore();
const deSupermercado = computed(() => sesion.tipoNegocio === 'supermercado');

const ventas = computed(() => props.resumen.pedidos.pagados);
const promedio = computed(() =>
  ventas.value > 0
    ? aDecimal(props.resumen.totalVendido).dividedBy(ventas.value).toDecimalPlaces(0)
    : null,
);
const totalPorCobrar = computed(() => sumar(props.porCobrar.map((pedido) => pedido.total)));
const cuentasAbiertas = computed(() => props.porCobrar.length);

/** Lo que valían los productos devueltos en el turno: lo vendido ya lo resta (ventas netas). */
const devuelto = computed(() => aDecimal(props.resumen.devoluciones?.valor ?? 0));

/** El detalle de lo vendido. Con devoluciones dice cuánto restó, para que la cifra no extrañe. */
function detalleDeLoVendido() {
  if (devuelto.value.greaterThan(0)) return `Menos ${formatearPesos(devuelto.value)} devueltos`;
  if (promedio.value === null) return 'Aún no hay ventas';
  return `${ventas.value} ${ventas.value === 1 ? 'venta' : 'ventas'} · promedio ${formatearPesos(promedio.value)}`;
}

const vendido = computed(() => ({
  titulo: 'Vendido en el turno',
  valor: props.resumen.totalVendido,
  icono: 'i-lucide-trending-up',
  detalle: detalleDeLoVendido(),
  pendiente: false,
}));

const tarjetasDelSupermercado = computed(() => [
  vendido.value,
  {
    titulo: 'Efectivo en el cajón',
    valor: props.resumen.efectivoEsperado,
    icono: 'i-lucide-banknote',
    // Las cifras de cada parte están en las otras tarjetas y en el cierre.
    detalle: 'Base + efectivo cobrado − lo sacado',
    pendiente: false,
  },
  {
    titulo: 'Retiros',
    valor: props.resumen.retiros ?? '0',
    icono: TIPOS_MOVIMIENTO_CAJA.retiro.icono,
    detalle: 'Guardado fuera del cajón',
    pendiente: false,
  },
  {
    titulo: 'Egresos',
    valor: props.resumen.egresos ?? '0',
    icono: TIPOS_MOVIMIENTO_CAJA.egreso.icono,
    detalle: 'Pagado con el efectivo de la caja',
    pendiente: false,
  },
  // Las devoluciones, solo si hubo: lo que salió del cajón para devolverle al cliente.
  ...(props.resumen.devoluciones?.cantidad
    ? [
        {
          titulo: 'Devoluciones',
          valor: props.resumen.devoluciones.efectivo,
          icono: 'i-lucide-undo-2',
          detalle: `${props.resumen.devoluciones.cantidad} ${props.resumen.devoluciones.cantidad === 1 ? 'devolución' : 'devoluciones'} en efectivo`,
          pendiente: false,
        },
      ]
    : []),
]);

/** Retiros y gastos del turno: el efectivo que ya no está en el cajón. */
const sacado = computed(() => sumar([props.resumen.retiros ?? '0', props.resumen.egresos ?? '0']));

const tarjetasDelRestaurante = computed(() => [
  vendido.value,
  {
    titulo: 'Efectivo en el cajón',
    valor: props.resumen.efectivoEsperado,
    icono: 'i-lucide-banknote',
    // Con retiros o gastos, lo que salió va en la cuenta (el detalle está debajo, en su lista).
    detalle: sacado.value.greaterThan(0)
      ? `Base + cobrado − ${formatearPesos(sacado.value)} sacados`
      : `Base ${formatearPesos(props.montoInicial)} + ${formatearPesos(props.resumen.ventasPorMetodo.efectivo)} cobrados`,
    pendiente: false,
  },
  {
    titulo: 'Por cobrar',
    valor: totalPorCobrar.value,
    icono: 'i-lucide-receipt',
    detalle:
      cuentasAbiertas.value === 0
        ? 'Todo cobrado'
        : `${cuentasAbiertas.value} ${cuentasAbiertas.value === 1 ? 'cuenta abierta' : 'cuentas abiertas'}`,
    // Se resalta mientras haya cuentas abiertas: no se puede cerrar la caja con ellas.
    pendiente: cuentasAbiertas.value > 0,
  },
  {
    titulo: 'Propinas',
    valor: props.resumen.propinas,
    icono: 'i-lucide-hand-coins',
    detalle: 'Para repartir al cierre',
    pendiente: false,
  },
]);

const tarjetas = computed(() =>
  deSupermercado.value ? tarjetasDelSupermercado.value : tarjetasDelRestaurante.value,
);
</script>

<template>
  <!-- Con cinco tarjetas (devoluciones), van en una fila en PC; en el celular la quinta ocupa
       el ancho. -->
  <div
    class="grid grid-cols-2 gap-3"
    :class="tarjetas.length > 4 ? 'lg:grid-cols-3 xl:grid-cols-5' : 'xl:grid-cols-4'"
  >
    <div
      v-for="tarjeta in tarjetas"
      :key="tarjeta.titulo"
      class="flex flex-col gap-3 rounded-xl p-4 ring-1 max-lg:odd:last:col-span-2"
      :class="tarjeta.pendiente ? 'bg-warning/5 ring-warning/40' : 'bg-default ring-default'"
    >
      <div class="flex items-center gap-2">
        <span
          class="grid size-8 shrink-0 place-items-center rounded-lg"
          :class="tarjeta.pendiente ? 'bg-warning/15' : 'bg-primary/10'"
        >
          <UIcon
            :name="tarjeta.icono"
            class="size-4"
            :class="tarjeta.pendiente ? 'text-warning' : 'text-primary'"
          />
        </span>
        <p class="truncate text-sm font-medium text-muted">{{ tarjeta.titulo }}</p>
      </div>
      <div class="min-w-0">
        <CifraAnimada
          :valor="tarjeta.valor"
          class="block truncate text-2xl font-bold text-highlighted"
        />
        <p class="cifra mt-0.5 truncate text-xs text-muted">{{ tarjeta.detalle }}</p>
      </div>
    </div>
  </div>
</template>
