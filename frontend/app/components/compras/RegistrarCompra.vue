<!--
  Registrar la mercancía que llegó de un proveedor (SuperZenda).
  - Se escanea cada producto con la pistola lectora, la cámara del celular o escribiendo el
    código o el PLU (ver useEscaneoDeProductos); "12*" antes del código pone 12 de una vez.
    F2 busca por nombre. Escanear otra vez un producto le suma una unidad.
  - En cada línea se escribe cuánto llegó y cuánto costó cada unidad; se ve lo que vale, cómo
    cambió el costo y cuánto se gana con el precio de hoy.
  - Al lado (abajo en el celular), el proveedor, la factura, de contado o a crédito, y el total.
  - La compra en curso queda guardada en el equipo (ver useBorradorDeCompra). Se envía con su
    clave de idempotencia y se reintenta sola si se cae la señal: nunca se registra dos veces.
  Al registrarla se muestra el resultado, con los costos que cambiaron para revisar precios.
-->
<script setup>
const proveedores = useProveedoresStore();
const sonidos = useSonidos();
const { borrador, agregar, cambiarLinea, quitar, vaciar } = useBorradorDeCompra();

onMounted(() => proveedores.cargar());

const campoEscaneo = useTemplateRef('campoEscaneo');
const enfocar = () => campoEscaneo.value?.enfocar();

// ── Agregar productos ──
const { aviso, cantidadPendiente, alEscanear, agregarProducto, limpiar } = useEscaneoDeProductos({
  agregar,
  textoAlAgregar: (producto) => `${producto.nombre} en la compra`,
});
const buscarAbierto = ref(false);

defineShortcuts({ f2: { usingInput: true, handler: () => (buscarAbierto.value = true) } });
watch(buscarAbierto, (abierto) => !abierto && enfocar());

// ── Revisar y registrar ──
const lineas = computed(() => borrador.value.lineas);
const total = computed(() => totalDeCompra(lineas.value));
/** Lo que falta para poder registrarla, o '' si está lista. */
const falta = computed(() => {
  if (!borrador.value.proveedorId) return 'Elige el proveedor';
  if (!lineas.value.length) return 'Escanea los productos que llegaron';
  if (!compraLista(lineas.value)) {
    return total.value.isZero() && lineas.value.every((linea) => subtotalDeCompra(linea))
      ? 'La compra no puede valer $ 0'
      : 'Completa la cantidad y el costo de cada producto';
  }
  return '';
});

const enviando = ref(false);
const reintentando = ref(false);
const error = ref('');
const resultado = ref(/** @type {any} */ (null));

async function registrar() {
  if (falta.value || enviando.value) return;
  enviando.value = true;
  error.value = '';
  const datos = borrador.value;
  const cuerpo = {
    claveIdempotencia: datos.claveIdempotencia,
    proveedorId: datos.proveedorId,
    formaPago: datos.formaPago,
    items: itemsDeCompraParaApi(datos.lineas),
    ...(datos.numeroFactura.trim() ? { numeroFactura: datos.numeroFactura.trim() } : {}),
    ...(datos.formaPago === 'credito' && datos.venceEl ? { venceEl: datos.venceEl } : {}),
    ...(datos.notas.trim() ? { notas: datos.notas.trim() } : {}),
  };
  try {
    resultado.value = await useApi().post('/compras', cuerpo, {
      reintentar: true,
      alReintentar: () => (reintentando.value = true),
    });
    vaciar();
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
    sonidos.error();
  } finally {
    enviando.value = false;
    reintentando.value = false;
  }
}

function otra() {
  resultado.value = null;
  limpiar();
  nextTick(enfocar);
}

const vaciando = ref(false);
function empezarDeNuevo() {
  vaciar();
  vaciando.value = false;
  limpiar();
  enfocar();
}
</script>

<template>
  <ResultadoDeCompra v-if="resultado" :resultado="resultado" @otra="otra" />

  <div v-else class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
    <!-- Los productos que llegaron. -->
    <section class="min-w-0 space-y-4" aria-label="Productos de la compra">
      <div class="flex items-start gap-2">
        <CampoDeEscaneo
          ref="campoEscaneo"
          class="min-w-0 flex-1"
          :cantidad-pendiente="cantidadPendiente"
          :aviso="aviso"
          :bloqueado="enviando"
          @escaneado="alEscanear"
        />
        <UButton
          size="xl"
          color="neutral"
          variant="outline"
          icon="i-lucide-search"
          class="h-14"
          aria-label="Buscar por nombre (F2)"
          @click="buscarAbierto = true"
        >
          <span class="hidden sm:inline">Buscar</span>
          <UKbd value="F2" class="ms-1 hidden lg:inline-flex" />
        </UButton>
        <EscanerConCamara :aviso="aviso" @leido="alEscanear" />
      </div>

      <UEmpty
        v-if="!lineas.length"
        icon="i-lucide-scan-barcode"
        title="Escanea lo que llegó"
        description="Cada producto entra con el último costo; cámbialo si la factura dice otro. «12*» antes del código pone 12 de una vez."
        class="rounded-xl ring-1 ring-default"
      />
      <div v-else class="overflow-hidden rounded-xl bg-default ring-1 ring-default">
        <div
          class="hidden grid-cols-[minmax(0,1fr)_7rem_9rem_7rem_auto] gap-x-3 border-b border-default bg-elevated/50 px-4 py-2 text-xs font-medium text-muted md:grid"
          aria-hidden="true"
        >
          <span>Producto</span>
          <span class="text-right">Cantidad</span>
          <span>Costo unitario</span>
          <span class="text-right">Valor</span>
          <span class="w-8" />
        </div>
        <TransitionGroup tag="ul" name="linea" class="divide-y divide-default">
          <LineaDeCompra
            v-for="linea in lineas"
            :key="linea.productoId"
            :linea="linea"
            @cambiar="(cambios) => cambiarLinea(linea.productoId, cambios)"
            @quitar="quitar(linea.productoId)"
          />
        </TransitionGroup>
      </div>
    </section>

    <!-- La compra: proveedor, cómo se paga y el total. -->
    <aside
      class="space-y-5 rounded-xl bg-default p-5 ring-1 ring-default lg:sticky lg:top-22 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto"
      aria-label="Datos de la compra"
    >
      <DatosDeLaCompra v-model:borrador="borrador" />

      <div class="border-t border-default pt-4">
        <div class="flex items-baseline justify-between gap-3">
          <span class="text-muted">
            Total · {{ lineas.length }} {{ lineas.length === 1 ? 'producto' : 'productos' }}
          </span>
          <CifraAnimada :valor="total.toFixed(2)" class="text-3xl font-bold text-highlighted" />
        </div>
      </div>

      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="error"
        role="alert"
      />
      <UButton
        block
        size="xl"
        icon="i-lucide-check"
        :label="reintentando ? 'Enviando… sin señal' : 'Registrar compra'"
        :loading="enviando"
        :disabled="Boolean(falta)"
        @click="registrar"
      />
      <p v-if="falta" class="text-center text-sm text-muted" aria-live="polite">{{ falta }}</p>

      <div v-if="lineas.length" class="text-center">
        <UButton
          v-if="!vaciando"
          color="neutral"
          variant="link"
          size="sm"
          label="Empezar de nuevo"
          @click="vaciando = true"
        />
        <span v-else class="inline-flex flex-wrap items-center justify-center gap-2 text-sm">
          ¿Quitar todos los productos?
          <UButton
            color="error"
            variant="soft"
            size="sm"
            label="Sí, quitar"
            @click="empezarDeNuevo"
          />
          <UButton color="neutral" variant="ghost" size="sm" label="No" @click="vaciando = false" />
        </span>
      </div>
    </aside>

    <BuscarProducto
      v-model:abierto="buscarAbierto"
      @elegir="(producto) => agregarProducto(producto)"
    />
  </div>
</template>

<style scoped>
/* Una línea nueva entra desde arriba; las demás bajan deslizándose. */
.linea-enter-from {
  opacity: 0;
  transform: translateY(-6px);
}
.linea-enter-active {
  transition:
    opacity 200ms ease-out,
    transform 200ms ease-out;
}
.linea-move {
  transition: transform 250ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
@media (prefers-reduced-motion: reduce) {
  .linea-enter-from {
    transform: none;
  }
  .linea-move {
    transition: none;
  }
}
</style>
