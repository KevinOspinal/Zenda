<!--
  Las ventas guardadas en este equipo sin internet (S7), de la más vieja a la más nueva: la
  hora, el total y si espera la señal o tuvo un problema.
  Con problema, según el motivo:
  - Cambió un precio o una promoción: "Registrar con el total de hoy". La diferencia va al pago
    en efectivo y se verá en el arqueo.
  - Otro (la caja estaba cerrada, la sesión cambió): "Reintentar" cuando se resuelva.
  - "Descartar" (solo quienes pueden anular ventas): la venta no se registra nunca. Pide
    confirmación, porque el dinero ya está en la caja.
-->
<script setup>
const abierto = defineModel('abierto', { type: Boolean, default: false });

const cajaSinConexion = useCajaSinConexionStore();
const sesion = useSesionStore();
const toast = useToast();

const puedeDescartar = computed(() => puede(sesion.rol, 'anularPedidos'));
const trabajando = ref('');
const porDescartar = ref(/** @type {string | null} */ (null));

watch(abierto, (estaAbierto) => {
  if (estaAbierto) cajaSinConexion.cargarVentas();
});

/**
 * Hace una acción sobre una venta y avisa si falla.
 * @param {string} uuid
 * @param {() => Promise<unknown>} accion
 */
async function hacer(uuid, accion) {
  trabajando.value = uuid;
  try {
    await accion();
  } catch (fallo) {
    toast.add({
      title: fallo instanceof Error ? fallo.message : MENSAJE_ERROR_GENERICO,
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
  } finally {
    trabajando.value = '';
  }
}

async function descartar() {
  const uuid = porDescartar.value;
  porDescartar.value = null;
  if (uuid) await hacer(uuid, () => cajaSinConexion.descartar(uuid));
}
</script>

<template>
  <UModal v-model:open="abierto" title="Ventas guardadas en este equipo">
    <template #body>
      <UEmpty
        v-if="!cajaSinConexion.ventas.length"
        icon="i-lucide-cloud-check"
        title="Todo enviado"
        description="No hay ventas guardadas en este equipo."
      />
      <ul v-else class="divide-y divide-default">
        <li
          v-for="venta in cajaSinConexion.ventas"
          :key="venta.uuidOffline"
          class="space-y-2 py-3 first:pt-0 last:pb-0"
        >
          <div class="flex items-center justify-between gap-3">
            <div>
              <p class="cifra font-semibold text-highlighted">{{ formatearPesos(venta.total) }}</p>
              <p class="text-sm text-muted">
                Vendida a las {{ formatearHora(venta.cuerpo.vendidaEn) }} ·
                {{ articulosDeVenta(venta.lineas) }} artículos
              </p>
            </div>
            <UBadge
              v-if="venta.estado === 'error'"
              color="error"
              variant="subtle"
              icon="i-lucide-circle-alert"
              label="No entró"
            />
            <UBadge
              v-else
              color="neutral"
              variant="subtle"
              icon="i-lucide-clock"
              label="Por enviar"
            />
          </div>
          <template v-if="venta.estado === 'error' && venta.error">
            <p class="text-sm text-error">{{ venta.error.mensaje }}</p>
            <div class="flex flex-wrap gap-2">
              <UButton
                v-if="venta.error.codigo === 'TOTAL_CAMBIO'"
                size="sm"
                icon="i-lucide-refresh-cw"
                label="Registrar con el total de hoy"
                :loading="trabajando === venta.uuidOffline"
                @click="
                  hacer(venta.uuidOffline, () =>
                    cajaSinConexion.registrarConElTotalDeHoy(venta.uuidOffline),
                  )
                "
              />
              <UButton
                v-else
                size="sm"
                icon="i-lucide-rotate-cw"
                label="Reintentar"
                :loading="trabajando === venta.uuidOffline"
                @click="
                  hacer(venta.uuidOffline, () => cajaSinConexion.reintentar(venta.uuidOffline))
                "
              />
              <UButton
                v-if="puedeDescartar"
                size="sm"
                color="error"
                variant="ghost"
                icon="i-lucide-trash-2"
                label="Descartar"
                @click="porDescartar = venta.uuidOffline"
              />
            </div>
          </template>
        </li>
      </ul>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-muted">
          {{
            cajaSinConexion.sinConexion
              ? 'Sin internet: se envían solas cuando vuelva.'
              : 'Se envían solas cada 30 segundos.'
          }}
        </p>
        <UButton
          icon="i-lucide-cloud-upload"
          label="Enviar ahora"
          :loading="cajaSinConexion.enviando"
          :disabled="!cajaSinConexion.ventas.some((venta) => venta.estado === 'pendiente')"
          @click="cajaSinConexion.revisar()"
        />
      </div>
    </template>
  </UModal>

  <UModal
    :open="Boolean(porDescartar)"
    title="¿Descartar esta venta?"
    description="No se registrará nunca: no contará en la caja, el inventario ni los reportes. El dinero ya se recibió, así que el arqueo mostrará la diferencia."
    @update:open="(valor) => !valor && (porDescartar = null)"
  >
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" label="Cancelar" @click="porDescartar = null" />
        <UButton
          color="error"
          icon="i-lucide-trash-2"
          label="Descartar la venta"
          @click="descartar"
        />
      </div>
    </template>
  </UModal>
</template>
