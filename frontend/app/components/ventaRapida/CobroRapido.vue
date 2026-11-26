<!--
  Cobrar la venta de la caja rápida (F12). Un solo paso: el total, el pago (efectivo con el
  cambio, tarjeta, transferencia, puntos o mixto) y Enter. La venta llega completa al API
  (POST /ventas).
  - Puntos por compra (con el módulo de clientes): al elegir al cliente se ven sus puntos y
    cuántos gana con esta compra; «Pagar con sus puntos» usa los que alcancen y deja el resto en
    efectivo. Si no le alcanzan, no se puede confirmar. El API lo vuelve a revisar al cobrar.
  - Sin internet (o si el cobro se queda sin respuesta), la venta se guarda en el equipo y se
    envía sola al volver la señal (S7): se ve el cambio, "Venta guardada" y su comprobante
    provisional para imprimir (sale solo si el equipo imprime al cobrar). Sin internet no se
    elige cliente ni se paga con puntos: eso necesita el API.
  - Si un precio cambió mientras se vendía, no se cobra otro valor sin avisar: se muestran los
    precios nuevos y el total nuevo, y se confirma de nuevo.
  - Al cobrar, el cambio en grande. Si este equipo lo tiene así (Perfil), el recibo se imprime
    solo. Enter empieza la venta siguiente.
  - En un cambio (stores/cambio.js), el saldo a favor de la devolución entra como un pago en
    efectivo con su número: solo se cobra la diferencia y, si el saldo es mayor, se dice cuánto
    devolverle.
-->
<script setup>
const abierto = defineModel('abierto', { type: Boolean, default: false });

const emit = defineEmits({
  /** Se cobró: la caja ya está lista para la venta siguiente. */
  cobrado: () => true,
});

const sesion = useSesionStore();
const ventaRapida = useVentaRapidaStore();
const cambioEnCurso = useCambioStore();
const cajaSinConexion = useCajaSinConexionStore();
const preferencias = usePreferenciasStore();
const toast = useToast();
const { imprimir, preparando: preparandoRecibo } = useImpresionDeRecibo();
/** Un negocio que factura no entrega recibo: tampoco comprobante provisional. */
const conComprobante = computed(() => !facturaElectronica(sesion.negocio?.regimenImpuesto));
/** El comprobante de la venta guardada ya salió una vez: los demás son copias. */
const comprobanteImpreso = ref(false);
const pantallaGrande = useMediaQuery('(min-width: 1024px)');
const botonSiguiente = useTemplateRef('botonSiguiente');

const pagos = ref(/** @type {import('~/utils/caja.js').PagoEnPantalla[]} */ ([]));
const cliente = ref(/** @type {any} */ (null));
const conClientes = computed(() => sesion.tiene('clientes'));
const conPuntos = computed(() => sesion.tipoNegocio === 'supermercado' && conClientes.value);
const {
  cuenta,
  reglas,
  cargando: cargandoCuenta,
  error: errorCuenta,
} = useCuentaDePuntos(cliente, conPuntos);
const pagaConPuntos = computed(() => montoConPuntos(pagos.value).greaterThan(0));
const problemaPuntos = computed(() =>
  problemaDePuntos({ pagos: pagos.value, cliente: cliente.value, cuenta: cuenta.value }),
);
/** Los que gana con lo que paga con dinero (como lo cuenta el API; el saldo cuenta como efectivo). */
const puntosAGanar = computed(() =>
  puntosQueGana(
    aDecimal(ventaRapida.total).minus(montoConPuntos(pagos.value)),
    reglas.value?.pesosPorPunto ?? null,
  ),
);

/** Paga con todos los puntos que alcancen y deja el resto en efectivo. */
function pagarConPuntos() {
  const nuevos = pagosConPuntos(estado.value.aPagar, cuenta.value?.valorEnPesos ?? null);
  if (nuevos) pagos.value = nuevos;
}
const cobrando = ref(false);
const error = ref('');
const resultado = ref(
  /** @type {{ pedido: any, cambio: string, advertencias: any[], repetida: boolean,
   *   sinConexion?: boolean, venta?: import('~/offline/ventas.js').VentaSinEnviar,
   *   puntos?: { ganados: number, usados: number, saldo: number } | null } | null} */ (null),
);
/** Lo que se le devolvió del saldo a favor al cobrar (si era mayor que la venta). */
const devueltoDelSaldo = ref(aDecimal(0));

/** Cómo queda la venta con el saldo a favor de un cambio (sin cambio, todo es por cobrar). */
const delCambio = computed(() =>
  cuentaDelCambio(ventaRapida.total, cambioEnCurso.saldo?.valor ?? null),
);
/** El saldo a favor alcanza para toda la venta: no se cobra nada más. */
const cubreTodo = computed(
  () => Boolean(cambioEnCurso.saldo) && delCambio.value.porCobrar.isZero(),
);

/** Los pagos al abrir: uno en efectivo por lo que falta cobrar (ninguno si el saldo alcanza). */
function pagosIniciales() {
  if (cubreTodo.value) return [];
  return [
    {
      metodo: /** @type {const} */ ('efectivo'),
      monto: montoComoTexto(delCambio.value.porCobrar),
      recibido: '',
      referencia: '',
    },
  ];
}

/**
 * Al abrir, el foco va a "¿Con cuánto paga?": se escribe el billete y Enter cobra.
 * @param {Event} evento
 */
function enfocarElPago(evento) {
  evento.preventDefault();
  nextTick(() => document.querySelector('#cobro-rapido input')?.focus());
}

watch(abierto, (estaAbierto) => {
  if (!estaAbierto) return;
  error.value = '';
  resultado.value = null;
  cliente.value = null;
  ventaRapida.preciosQueCambiaron = [];
  devueltoDelSaldo.value = aDecimal(0);
  pagos.value = pagosIniciales();
});

const estado = computed(() =>
  estadoDelCobro({ total: delCambio.value.porCobrar, propina: '0', pagos: pagos.value }),
);

// Con un solo pago, su monto sigue a lo que falta cobrar (cambia si se actualizaron los precios).
watch(
  () => delCambio.value.porCobrar.toString(),
  () => {
    if (resultado.value) return;
    const unico = pagos.value[0];
    if (pagos.value.length === 1 && unico) unico.monto = montoComoTexto(delCambio.value.porCobrar);
    else if (!pagos.value.length && !cubreTodo.value) pagos.value = pagosIniciales();
  },
);

const puedeConfirmar = computed(
  () =>
    !ventaRapida.vacia &&
    (cubreTodo.value || estado.value.cuadra) &&
    pagos.value.every(recibidoAlcanza) &&
    // Con puntos: con el cliente elegido, sus puntos cargados y que le alcancen.
    (!pagaConPuntos.value ||
      (!cajaSinConexion.sinConexion && Boolean(cuenta.value) && !problemaPuntos.value)),
);

async function confirmar() {
  if (!puedeConfirmar.value || cobrando.value) return;
  cobrando.value = true;
  error.value = '';
  try {
    // Con un cambio, primero el saldo a favor; luego lo que paga el cliente.
    const { aplicado, aDevolver } = delCambio.value;
    const delSaldo = cambioEnCurso.saldo
      ? [pagoDelSaldo(aplicado, cambioEnCurso.saldo.numeros)]
      : [];
    const respuesta = await ventaRapida.cobrar({
      pagos: [...delSaldo, ...pagosParaApi(pagos.value)],
      ...(cliente.value && !cajaSinConexion.sinConexion ? { clienteId: cliente.value.id } : {}),
    });
    resultado.value = respuesta;
    // El saldo ya se usó: si era mayor que la venta, se le devuelve el resto.
    if (cambioEnCurso.saldo) {
      devueltoDelSaldo.value = aDevolver;
      cambioEnCurso.terminar();
    }
    // Enter empieza la venta siguiente.
    nextTick(() => botonSiguiente.value?.$el?.focus());
    avisarInventario(respuesta.advertencias);
    emit('cobrado');
    // El recibo sale solo si este equipo lo tiene así (y no si la venta ya se había cobrado).
    if (preferencias.imprimirAlCobrar && respuesta.pedido?.recibo && !respuesta.repetida) {
      imprimir(respuesta.pedido).catch(() => {});
    }
    comprobanteImpreso.value = false;
    if (preferencias.imprimirAlCobrar && respuesta.venta) imprimirComprobante();
  } catch (fallo) {
    error.value = mensajeDelFallo(fallo);
  } finally {
    cobrando.value = false;
  }
}

/** El comprobante provisional de la venta guardada sin internet. */
async function imprimirComprobante() {
  if (!resultado.value?.venta || !conComprobante.value) return;
  try {
    const { pedido, negocio } = await cajaSinConexion.comprobanteDe(resultado.value.venta);
    await imprimir(pedido, { copia: comprobanteImpreso.value, negocio });
    comprobanteImpreso.value = true;
  } catch {
    // Sin la impresora o los datos, la venta igual quedó guardada.
  }
}

const textoDeConfirmar = computed(() => {
  if (!cubreTodo.value) return `Confirmar cobro · ${formatearPesos(estado.value.aPagar)}`;
  const { aDevolver } = delCambio.value;
  return aDevolver.greaterThan(0)
    ? `Confirmar · devuélvele ${formatearPesos(aDevolver)}`
    : 'Confirmar el cambio';
});

const tituloDelCobro = computed(() => {
  if (!resultado.value) return 'Cobrar';
  if (resultado.value.sinConexion) return 'Venta guardada';
  return resultado.value.repetida ? 'Ya quedó cobrada' : 'Venta cobrada';
});

/** @param {unknown} fallo */
function mensajeDelFallo(fallo) {
  if (fallo instanceof ErrorApi && fallo.codigo === 'TOTAL_CAMBIO') {
    return `${fallo.mensajeTecnico ?? fallo.message}.`;
  }
  return fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
}

/** @param {{ nombre: string, stock: string }[]} advertencias */
function avisarInventario(advertencias = []) {
  for (const advertencia of advertencias) {
    toast.add({
      title: `Revisa el inventario de ${advertencia.nombre}`,
      description: `Quedó en ${formatearCantidad(advertencia.stock)}.`,
      icon: 'i-lucide-package',
      color: 'warning',
    });
  }
}
</script>

<template>
  <UModal
    v-model:open="abierto"
    :title="tituloDelCobro"
    :fullscreen="!pantallaGrande"
    :dismissible="!cobrando"
    :content="{ onOpenAutoFocus: enfocarElPago }"
    :ui="{ content: 'lg:max-w-2xl' }"
  >
    <template #body>
      <div v-if="resultado?.sinConexion" class="space-y-5 py-4 text-center">
        <div>
          <p class="text-sm font-medium text-muted">Cambio</p>
          <p class="cifra text-5xl font-extrabold text-highlighted">
            {{ formatearPesos(aDecimal(resultado.cambio).plus(devueltoDelSaldo)) }}
          </p>
        </div>
        <UAlert
          color="warning"
          variant="subtle"
          icon="i-lucide-cloud-off"
          title="Venta guardada en este equipo"
          description="No hay internet: se envía sola cuando vuelva. No le cobres otra vez al cliente."
          class="text-left"
          role="status"
        />
        <UButton
          v-if="conComprobante"
          size="xl"
          color="neutral"
          variant="outline"
          icon="i-lucide-printer"
          label="Imprimir comprobante"
          :loading="preparandoRecibo"
          @click="imprimirComprobante"
        />
      </div>
      <div v-else-if="resultado">
        <UAlert
          v-if="resultado.repetida"
          color="info"
          variant="subtle"
          icon="i-lucide-shield-check"
          title="Esta venta ya estaba cobrada"
          description="El cobro anterior sí llegó. No le cobres otra vez al cliente."
          role="alert"
        />
        <CobroRegistrado :resultado="resultado" :del-saldo="devueltoDelSaldo.toFixed(2)" />
        <p
          v-if="resultado.puntos && cliente"
          class="cifra mt-3 flex items-center gap-2 rounded-xl bg-warning/10 px-4 py-3 text-sm"
        >
          <UIcon name="i-lucide-star" class="size-5 shrink-0 text-warning" />
          <span>
            {{ cliente.nombre }}
            <template v-if="resultado.puntos.ganados">
              ganó <strong>{{ formatearPuntos(resultado.puntos.ganados) }}</strong> ·
            </template>
            ahora tiene <strong>{{ formatearPuntos(resultado.puntos.saldo) }}</strong>
          </span>
        </p>
      </div>

      <form v-else id="cobro-rapido" class="space-y-6" @submit.prevent="confirmar">
        <div class="rounded-2xl bg-elevated/60 p-5 text-center ring-1 ring-default">
          <p class="text-sm font-medium text-muted">
            Total · {{ textoDeArticulos(ventaRapida.articulos) }}
          </p>
          <CifraAnimada
            :valor="ventaRapida.total"
            class="text-5xl font-bold tracking-tight text-highlighted"
          />
          <SaldoEnElCobro
            v-if="cambioEnCurso.saldo"
            :saldo="cambioEnCurso.saldo"
            :cuenta="delCambio"
            class="mt-4"
          />
        </div>

        <!-- Un precio cambió mientras se vendía: cuáles y cuánto quedó el total. -->
        <UAlert
          v-if="ventaRapida.preciosQueCambiaron.length"
          color="warning"
          variant="subtle"
          icon="i-lucide-tag"
          title="Cambiaron estos precios. Avísale al cliente y cobra de nuevo:"
          role="alert"
        >
          <template #description>
            <ul class="cifra mt-1 space-y-0.5">
              <li v-for="cambio in ventaRapida.preciosQueCambiaron" :key="cambio.nombre">
                {{ cambio.nombre }}: {{ formatearPesos(cambio.antes) }} →
                <strong>{{ formatearPesos(cambio.ahora) }}</strong>
              </li>
            </ul>
          </template>
        </UAlert>

        <PagosDelCobro
          v-if="!cubreTodo"
          v-model="pagos"
          :a-pagar="estado.aPagar"
          :con-puntos="conPuntos"
        />

        <div v-if="!cubreTodo" class="space-y-2" aria-live="polite">
          <p class="cifra text-sm font-medium">
            <span v-if="estado.cuadra" class="text-success">✓ Los pagos cuadran</span>
            <span v-else-if="estado.sobrante.greaterThan(0)" class="text-error">
              Sobran {{ formatearPesos(estado.sobrante) }}: revisa los montos
            </span>
            <span v-else class="text-muted">Faltan {{ formatearPesos(estado.faltante) }}</span>
          </p>
          <p
            v-if="estado.cambio.greaterThan(0)"
            class="cifra rounded-xl bg-success/10 px-4 py-3 text-xl font-bold text-success"
          >
            Cambio: {{ formatearPesos(estado.cambio) }}
          </p>
        </div>

        <p
          v-if="conClientes && cajaSinConexion.sinConexion"
          class="flex items-center gap-2 text-sm text-muted"
        >
          <UIcon name="i-lucide-cloud-off" class="size-4 shrink-0" />
          Sin internet no se elige cliente ni se paga con puntos.
        </p>
        <div v-else-if="conClientes" class="space-y-2">
          <SelectorCliente
            v-model="cliente"
            :etiqueta="
              pagaConPuntos
                ? '¿Quién paga con sus puntos?'
                : conPuntos
                  ? 'Cliente para sus puntos o la factura (opcional)'
                  : undefined
            "
            :abrir="pagaConPuntos"
          />
          <!-- Sus puntos: cuántos tiene, cuántos gana con esta compra y pagar con ellos. -->
          <template v-if="conPuntos && cliente">
            <p v-if="cargandoCuenta" class="text-sm text-muted">Revisando sus puntos…</p>
            <p v-else-if="errorCuenta" class="text-sm text-error" role="alert">{{ errorCuenta }}</p>
            <div
              v-else-if="cuenta"
              class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning/10 px-4 py-3"
            >
              <p class="cifra text-sm">
                <UIcon
                  name="i-lucide-star"
                  class="me-1 inline size-4 align-text-bottom text-warning"
                />
                Tiene <strong class="text-highlighted">{{ formatearPuntos(cuenta.puntos) }}</strong>
                <template v-if="cuenta.valorEnPesos">
                  ({{ formatearPesos(cuenta.valorEnPesos) }})</template
                ><template v-if="puntosAGanar"> · gana {{ puntosAGanar }} con esta compra</template>
              </p>
              <UButton
                v-if="
                  !pagaConPuntos &&
                  cuenta.valorEnPesos &&
                  aDecimal(cuenta.valorEnPesos).greaterThan(0)
                "
                color="warning"
                variant="soft"
                icon="i-lucide-star"
                label="Pagar con sus puntos"
                @click="pagarConPuntos"
              />
            </div>
            <p v-if="problemaPuntos" class="text-sm font-medium text-error" role="alert">
              {{ problemaPuntos }}
            </p>
          </template>
          <p v-else-if="pagaConPuntos" class="text-sm font-medium text-warning" role="alert">
            {{ problemaPuntos }}
          </p>
        </div>
      </form>
    </template>

    <template #footer>
      <div class="w-full space-y-3">
        <UAlert
          v-if="error && !resultado"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="error"
          role="alert"
        />
        <UButton
          v-if="resultado"
          ref="botonSiguiente"
          size="xl"
          block
          icon="i-lucide-scan-barcode"
          label="Siguiente venta"
          @click="abierto = false"
        />
        <UButton
          v-else
          type="submit"
          form="cobro-rapido"
          size="xl"
          block
          icon="i-lucide-check"
          :label="textoDeConfirmar"
          :loading="cobrando"
          :disabled="!puedeConfirmar"
        />
      </div>
    </template>
  </UModal>
</template>
