<!--
  Tablero del dueño: cómo va el negocio en el periodo elegido.
  - Indicadores: ventas (netas: ya restan las devoluciones, y lo dicen), número de ventas,
    ticket promedio, propinas (en SuperZenda, el margen) y anulaciones.
  - SuperZenda: el margen por producto (lo vendido menos lo que costó) y el informe del
    periodo en Excel (planes Super y Super Pro).
  - Ventas por hora (con la hora pico) y, si el periodo tiene varios días, por día.
  - Productos más vendidos, métodos de pago, ventas por canal (tipo de pedido y origen), las
    adiciones y opciones más pedidas (si se vendió alguna) y, con el módulo de promociones, lo
    descontado con cada una (si se usó alguna).
  Las cifras las calcula el backend (GET /reportes/*); aquí solo se muestran.
-->
<script setup>
definePageMeta({ seccion: 'reportes' });

const rango = ref(rangoDePeriodo('hoy'));
const resumen = ref(/** @type {any} */ (null));
const porProducto = ref(/** @type {any} */ (null));
const porMetodo = ref(/** @type {any} */ (null));
const porOpcion = ref(/** @type {any} */ (null));
const margen = ref(/** @type {any} */ (null));
const porPromocion = ref(/** @type {any} */ (null));
const sesion = useSesionStore();
/** El margen sale del costo de las compras: es de SuperZenda. */
const conMargen = computed(() => sesion.tipoNegocio === 'supermercado');
/** Lo descontado con las promociones: con su módulo (planes Pro, Super y Super Pro). */
const conPromociones = computed(() => sesion.tiene('promociones'));
const cargando = ref(true);
const error = ref('');

// Cada carga lleva un número. Si el dueño cambia de periodo antes de que llegue una
// respuesta, esa respuesta se descarta para no mostrar cifras de otro periodo.
let ultimaCarga = 0;

async function cargar() {
  const estaCarga = ++ultimaCarga;
  cargando.value = true;
  error.value = '';
  try {
    const api = useApi();
    const consulta = { desde: rango.value.desde, hasta: rango.value.hasta };
    const respuestas = await Promise.all([
      api.get('/reportes/resumen', consulta),
      api.get('/reportes/por-producto', consulta),
      api.get('/reportes/por-metodo-pago', consulta),
      api.get('/reportes/por-opcion', consulta),
      conMargen.value ? api.get('/reportes/margen', consulta) : null,
      conPromociones.value ? api.get('/reportes/promociones', consulta) : null,
    ]);
    if (estaCarga !== ultimaCarga) return;
    [
      resumen.value,
      porProducto.value,
      porMetodo.value,
      porOpcion.value,
      margen.value,
      porPromocion.value,
    ] = respuestas;
  } catch (fallo) {
    if (estaCarga !== ultimaCarga) return;
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  } finally {
    if (estaCarga === ultimaCarga) cargando.value = false;
  }
}
watch(rango, cargar, { immediate: true, deep: true });

const hayVentas = computed(() => (resumen.value?.ventas ?? 0) > 0);
/** Debajo de las ventas: la base y el impuesto y, si hubo devoluciones, cuánto restaron. */
const detalleDeVentas = computed(() => {
  const { subtotal, impuestos, devoluciones } = resumen.value;
  const baseEImpuesto = `${formatearPesos(subtotal)} · impuesto ${formatearPesos(impuestos)}`;
  if (devoluciones?.cantidad) {
    return `Menos ${formatearPesos(devoluciones.total)} devueltos · base ${baseEImpuesto}`;
  }
  return `Base ${baseEImpuesto}`;
});
const variosDias = computed(() => diasDelRango(rango.value) > 1);
const pico = computed(() => horaPico(resumen.value?.porHora ?? []));
const porHora = computed(() => completarHoras(resumen.value?.porHora ?? []));
const porDia = computed(() =>
  (resumen.value?.porDia ?? []).map((/** @type {any} */ dia) => ({
    etiqueta: formatearFechaCorta(`${dia.fecha}T12:00:00-05:00`),
    ventas: dia.ventas,
    total: aDecimal(dia.total).toNumber(),
  })),
);

// Indicadores: en celular, Ventas ocupa la primera fila y los demás van de a dos. Entre 1024
// y 1279 px, Ventas ocupa una fila y los otros cuatro van debajo. Desde 1280 px, todos en una
// fila, con Ventas (la cifra más larga y la principal) 1,5 veces más ancha que los demás.
const CUADRICULA_INDICADORES =
  'grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-[3fr_repeat(4,minmax(0,2fr))]';
const ANCHO_DE_VENTAS = 'col-span-2 lg:col-span-4 xl:col-span-1';
</script>

<template>
  <div class="space-y-6">
    <!-- El informe del periodo también se descarga en Excel (cada tipo de negocio tiene el suyo). -->
    <div class="flex flex-wrap items-start justify-between gap-3">
      <SelectorPeriodo v-model="rango" />
      <DescargarInformeExcel :rango="rango" />
    </div>

    <div v-if="cargando && !resumen" class="space-y-4">
      <div :class="CUADRICULA_INDICADORES">
        <USkeleton
          v-for="n in 5"
          :key="n"
          class="h-28 rounded-xl"
          :class="n === 1 && ANCHO_DE_VENTAS"
        />
      </div>
      <USkeleton class="h-80 rounded-xl" />
    </div>

    <UEmpty
      v-else-if="error"
      icon="i-lucide-wifi-off"
      title="No pudimos cargar los reportes"
      :description="error"
      :actions="[{ label: 'Reintentar', icon: 'i-lucide-rotate-cw', onClick: cargar }]"
    />

    <template v-else-if="resumen">
      <div class="transition-opacity" :class="[CUADRICULA_INDICADORES, cargando && 'opacity-60']">
        <TarjetaIndicador
          :class="ANCHO_DE_VENTAS"
          destacada
          titulo="Ventas"
          icono="i-lucide-trending-up"
          :valor="resumen.total"
          :detalle="detalleDeVentas"
        />
        <TarjetaIndicador
          titulo="Número de ventas"
          icono="i-lucide-receipt"
          :texto="String(resumen.ventas)"
          :detalle="pico ? `Hora pico: ${etiquetaDeHora(pico.hora)}` : ''"
        />
        <TarjetaIndicador
          titulo="Ticket promedio"
          icono="i-lucide-scale"
          :valor="resumen.ticketPromedio"
        />
        <TarjetaIndicador
          v-if="margen"
          titulo="Margen"
          icono="i-lucide-piggy-bank"
          :valor="margen.margen"
          :detalle="
            aDecimal(margen.ventasConCosto).isZero()
              ? 'Registra compras con costo para ver el margen'
              : `${formatearPorcentaje(margen.margenPorcentaje)} de lo vendido sin impuestos`
          "
        />
        <TarjetaIndicador
          v-else
          titulo="Propinas"
          icono="i-lucide-hand-coins"
          :valor="resumen.propinas"
          detalle="Para los trabajadores; no suman a las ventas"
        />
        <TarjetaIndicador
          titulo="Anulaciones"
          icono="i-lucide-ban"
          :texto="String(resumen.anulaciones.cantidad)"
          :detalle="`Por ${formatearPesos(resumen.anulaciones.total)}`"
        />
      </div>

      <UEmpty
        v-if="!hayVentas"
        icon="i-lucide-chart-column"
        title="Aún no hay ventas en este periodo"
        description="Cuando se cobren pedidos, aquí verás cómo va el negocio."
      />

      <template v-else>
        <div class="grid gap-5 xl:grid-cols-2">
          <GraficaVentas
            titulo="Ventas por hora"
            :descripcion="pico ? `La hora pico fue ${aLaHora(pico.hora)}` : ''"
            tipo="bar"
            :filas="porHora"
          />
          <GraficaVentas
            v-if="variosDias"
            titulo="Ventas por día"
            descripcion="Cómo se movieron las ventas en el periodo."
            tipo="area"
            :filas="porDia"
          />
          <MetodosDePago v-else :metodos="porMetodo.metodos" :total="porMetodo.total" />
        </div>

        <div class="grid gap-5 xl:grid-cols-2">
          <TopProductos :productos="porProducto.productos" />
          <MargenPorProducto v-if="margen?.productos.length" :margen="margen" />
          <MetodosDePago v-if="variosDias" :metodos="porMetodo.metodos" :total="porMetodo.total" />
          <VentasPorCanal
            v-if="resumen.porTipo && resumen.porOrigen"
            :por-tipo="resumen.porTipo"
            :por-origen="resumen.porOrigen"
          />
          <OpcionesMasPedidas
            v-if="porOpcion.opciones.length"
            :opciones="porOpcion.opciones"
            :total="porOpcion.total"
          />
          <PromocionesDelPeriodo v-if="porPromocion?.promociones.length" :reporte="porPromocion" />
        </div>
      </template>
    </template>
  </div>
</template>
