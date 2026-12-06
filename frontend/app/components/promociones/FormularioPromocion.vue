<!--
  Crear o cambiar una promoción (gerencia): el producto, el nombre que ve el cliente, el tipo
  con sus datos y, si se quiere, desde y hasta cuándo rige. En un restaurante también los días
  de la semana y una franja horaria (la hora feliz), que cuenta la hora en que se pidió cada
  plato. Abajo, un ejemplo de lo que paga el cliente con ella, para revisarla antes de guardar.
  Las cuentas del ejemplo son las de utils/promociones.js; las de verdad, las del backend.
-->
<script setup>
const props = defineProps({
  /** La promoción a cambiar (forma de GET /promociones); sin ella, se crea una nueva. */
  promocion: { type: /** @type {import('vue').PropType<any>} */ (Object), default: null },
});

const emit = defineEmits({
  /** @param {any} _promocion */
  guardada: (_promocion) => true,
});

const toast = useToast();
const sesion = useSesionStore();
const formulario = ref(
  formularioDePromocion(props.promocion, { restaurante: sesion.esRestaurante }),
);
const problema = computed(() => problemaDeLaPromocion(formulario.value));
const ejemplo = computed(() => ejemploDeLaPromocion(formulario.value));
const unidad = computed(() => formulario.value.producto?.unidad ?? 'unidad');
const porUnidad = computed(() => unidad.value === 'unidad');
/** El problema se muestra después del primer intento de guardar. */
const intento = ref(false);
const guardando = ref(false);

const tipos = computed(() =>
  Object.entries(TIPOS_PROMOCION).map(([valor, tipo]) => ({
    value: valor,
    label: tipo.etiqueta,
    description: sesion.esRestaurante ? tipo.descripcionRestaurante : tipo.descripcion,
    disabled: valor === 'lleve_pague' && !porUnidad.value,
  })),
);

// ── Días y hora feliz (solo restaurantes) ──
const horario = computed(() => describirHorario(formulario.value));
/** @param {number} dia 0 = domingo. */
const diaElegido = (dia) => formulario.value.diasSemana.includes(dia);
/** @param {number} dia */
function alternarDia(dia) {
  const dias = formulario.value.diasSemana;
  formulario.value.diasSemana = diaElegido(dia) ? dias.filter((d) => d !== dia) : [...dias, dia];
}
function quitarFranja() {
  formulario.value.horaDesde = '';
  formulario.value.horaHasta = '';
}

// ── El producto ──
const buscando = ref(false);
/** @param {any} producto */
function elegirProducto(producto) {
  formulario.value.producto = {
    id: producto.id,
    nombre: producto.nombre,
    precio: producto.precio,
    unidad: producto.unidad ?? 'unidad',
  };
  if (!formulario.value.nombre.trim()) formulario.value.nombre = producto.nombre;
  if (formulario.value.tipo === 'lleve_pague' && (producto.unidad ?? 'unidad') !== 'unidad') {
    formulario.value.tipo = 'descuento';
  }
  buscando.value = false;
}

async function guardar() {
  intento.value = true;
  if (problema.value) return;
  const datos = promocionParaApi(formulario.value);
  guardando.value = true;
  try {
    const guardada = props.promocion
      ? await useApi().put(`/promociones/${props.promocion.id}`, datos)
      : await useApi().post('/promociones', datos);
    toast.add({
      title: props.promocion ? 'Promoción guardada' : 'Promoción creada',
      icon: 'i-lucide-circle-check',
      color: 'success',
    });
    emit('guardada', guardada);
  } catch (fallo) {
    toast.add({
      title: fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO,
      icon: 'i-lucide-circle-alert',
      color: 'error',
    });
  } finally {
    guardando.value = false;
  }
}
</script>

<template>
  <form class="space-y-5" novalidate @submit.prevent="guardar">
    <UFormField label="Producto" required>
      <button
        type="button"
        class="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ring-1 ring-accented transition hover:bg-elevated/60 focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none"
        @click="buscando = true"
      >
        <UIcon name="i-lucide-package" class="size-5 shrink-0 text-muted" />
        <span v-if="formulario.producto" class="min-w-0 flex-1">
          <span class="block truncate font-medium text-highlighted">
            {{ formulario.producto.nombre }}
          </span>
          <span class="cifra block text-sm text-muted">
            {{ precioConUnidad(formatearPesos(formulario.producto.precio), unidad) }}
          </span>
        </span>
        <span v-else class="flex-1 text-muted">Elige el producto</span>
        <UIcon name="i-lucide-search" class="size-4 shrink-0 text-muted" />
      </button>
    </UFormField>

    <UFormField
      label="Nombre"
      :hint="
        sesion.esRestaurante
          ? 'Sale en la cuenta, la precuenta y el recibo'
          : 'Lo ve el cliente en la caja y en el recibo'
      "
      required
    >
      <UInput
        v-model="formulario.nombre"
        size="lg"
        class="w-full"
        maxlength="80"
        :placeholder="sesion.esRestaurante ? 'Cerveza 2x1' : 'Gaseosa 3x2'"
      />
    </UFormField>

    <UFormField label="Tipo">
      <URadioGroup v-model="formulario.tipo" :items="tipos" variant="card" />
    </UFormField>

    <UFormField v-if="formulario.tipo === 'descuento'" label="Descuento" hint="Porcentaje">
      <UInput
        v-model="formulario.porcentaje"
        size="lg"
        class="w-full"
        inputmode="decimal"
        placeholder="20"
      >
        <template #trailing><span class="text-muted">%</span></template>
      </UInput>
    </UFormField>

    <div v-else-if="formulario.tipo === 'lleve_pague'" class="grid grid-cols-2 gap-4">
      <UFormField label="Lleve">
        <UInput v-model="formulario.lleve" size="lg" class="w-full" inputmode="numeric" />
      </UFormField>
      <UFormField label="Pague">
        <UInput v-model="formulario.pague" size="lg" class="w-full" inputmode="numeric" />
      </UFormField>
    </div>

    <div v-else class="grid gap-4 sm:grid-cols-2">
      <UFormField label="Desde" :hint="porUnidad ? 'Unidades' : datosDeUnidad(unidad).corta">
        <UInput
          v-model="formulario.cantidadMinima"
          size="lg"
          class="w-full"
          :inputmode="porUnidad ? 'numeric' : 'decimal'"
          placeholder="3"
        />
      </UFormField>
      <UFormField
        label="Precio de la promoción"
        :hint="porUnidad ? 'Cada unidad' : `Cada ${datosDeUnidad(unidad).corta}`"
      >
        <CampoDinero v-model="formulario.precioPromocion" size="lg" />
      </UFormField>
    </div>

    <div class="grid grid-cols-2 gap-4">
      <UFormField label="Rige desde" hint="Opcional">
        <UInput
          v-model="formulario.desde"
          type="date"
          size="lg"
          class="w-full"
          :max="formulario.hasta || undefined"
        />
      </UFormField>
      <UFormField label="Hasta" hint="Opcional">
        <UInput
          v-model="formulario.hasta"
          type="date"
          size="lg"
          class="w-full"
          :min="formulario.desde || undefined"
        />
      </UFormField>
    </div>

    <!-- Restaurantes: los días y la franja (hora feliz). -->
    <template v-if="sesion.esRestaurante">
      <UFormField label="Días" hint="Sin elegir ninguno, todos">
        <div class="grid grid-cols-7 gap-1.5" role="group" aria-label="Días en que rige">
          <UButton
            v-for="dia in DIAS_SEMANA"
            :key="dia.valor"
            :label="dia.corto"
            :color="diaElegido(dia.valor) ? 'primary' : 'neutral'"
            :variant="diaElegido(dia.valor) ? 'solid' : 'outline'"
            size="lg"
            class="h-11 justify-center px-0"
            :aria-label="dia.nombre"
            :aria-pressed="diaElegido(dia.valor)"
            @click="alternarDia(dia.valor)"
          />
        </div>
      </UFormField>

      <div class="space-y-2" role="group" aria-labelledby="titulo-hora-feliz">
        <div class="flex items-baseline justify-between gap-2 text-sm">
          <p id="titulo-hora-feliz" class="font-medium text-default">Hora feliz</p>
          <span class="text-muted">Opcional</span>
        </div>
        <div class="grid grid-cols-2 gap-4">
          <UFormField label="Desde">
            <UInput
              v-model="formulario.horaDesde"
              type="time"
              size="lg"
              class="w-full"
              aria-label="Hora feliz desde"
            />
          </UFormField>
          <UFormField label="Hasta">
            <UInput
              v-model="formulario.horaHasta"
              type="time"
              size="lg"
              class="w-full"
              aria-label="Hora feliz hasta"
            />
          </UFormField>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p class="text-sm text-muted">
            Cuenta la hora en que se pidió cada plato. Puede pasar la medianoche.
          </p>
          <UButton
            v-if="formulario.horaDesde || formulario.horaHasta"
            color="neutral"
            variant="link"
            size="sm"
            class="px-0"
            label="Quitar la franja"
            @click="quitarFranja"
          />
        </div>
      </div>

      <p v-if="horario" class="flex items-start gap-2 text-sm text-toned">
        <UIcon name="i-lucide-clock" class="mt-0.5 size-4 shrink-0 text-muted" />
        Rige: {{ horario }}
      </p>
    </template>

    <USwitch
      v-model="formulario.activa"
      label="Activa"
      :description="
        sesion.esRestaurante
          ? 'Pausada, no se aplica aunque esté en sus fechas y horas.'
          : 'Pausada, la caja no la aplica aunque esté en sus fechas.'
      "
    />

    <!-- El ejemplo: lo justo para que aplique. -->
    <div
      v-if="ejemplo && formulario.producto"
      class="cifra flex items-start gap-3 rounded-xl bg-success/10 p-4 text-sm"
    >
      <UIcon name="i-lucide-tag" class="mt-0.5 size-5 shrink-0 text-success" />
      <p>
        Lleva {{ formatearExistencias(ejemplo.cantidad, unidad) }} de
        {{ formulario.producto.nombre }}: paga
        <strong class="text-highlighted">{{ formatearPesos(ejemplo.conPromocion) }}</strong>
        en vez de <span class="line-through">{{ formatearPesos(ejemplo.sinPromocion) }}</span
        >.
      </p>
    </div>

    <p v-if="intento && problema" class="text-sm text-error" role="alert">{{ problema }}</p>

    <UButton
      type="submit"
      size="lg"
      block
      icon="i-lucide-save"
      :label="promocion ? 'Guardar cambios' : 'Crear promoción'"
      :loading="guardando"
    />

    <BuscarProducto
      v-model:abierto="buscando"
      :placeholder="sesion.esRestaurante ? 'Plato o bebida: cerveza, hamburguesa…' : undefined"
      @elegir="elegirProducto"
    />
  </form>
</template>
