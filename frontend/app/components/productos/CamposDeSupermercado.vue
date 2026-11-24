<!--
  Los datos de un producto de supermercado en su formulario: códigos de barras, cómo se vende
  (por unidad o a granel), el PLU de la balanza (en lo que se pesa), la marca, el costo con la
  ganancia que deja y las existencias mínimas.
-->
<script setup>
const props = defineProps({
  /** Precio de venta escrito en el formulario, para mostrar la ganancia. */
  precio: { type: String, default: '' },
  /** Si controla inventario: solo entonces tiene sentido el mínimo. */
  controlaStock: { type: Boolean, default: false },
});

const codigos = defineModel('codigos', {
  type: /** @type {import('vue').PropType<string[]>} */ (Array),
  required: true,
});
const unidad = defineModel('unidad', { type: String, required: true });
const plu = defineModel('plu', { type: String, required: true });
const marca = defineModel('marca', { type: String, required: true });
const costo = defineModel('costo', { type: String, required: true });
const stockMinimo = defineModel('stockMinimo', { type: String, required: true });

const sesion = useSesionStore();

const opcionesUnidad = Object.entries(UNIDADES_VENTA).map(([value, datos]) => ({
  value,
  label: datos.etiqueta,
}));
const aGranel = computed(() => datosDeUnidad(unidad.value).aGranel);
const ganancia = computed(() =>
  esMontoValido(props.precio) && esMontoValido(costo.value)
    ? gananciaDelProducto(props.precio, costo.value)
    : null,
);
</script>

<template>
  <div class="space-y-4">
    <UFormField
      label="Códigos de barras"
      name="codigos"
      hint="Opcional"
      help="Los que trae el empaque. Si tiene varias presentaciones, agrégalos todos."
    >
      <CampoCodigos v-model="codigos" />
    </UFormField>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField label="Cómo se vende" name="unidad">
        <USelect v-model="unidad" :items="opcionesUnidad" size="lg" class="w-full" />
      </UFormField>
      <UFormField
        v-if="aGranel"
        label="PLU de la balanza"
        name="plu"
        hint="Opcional"
        help="El código del producto en la balanza."
      >
        <UInput
          v-model="plu"
          size="lg"
          class="w-full"
          inputmode="numeric"
          autocomplete="off"
          placeholder="42"
          :ui="{ base: 'font-mono tabular-nums' }"
        />
      </UFormField>
      <UFormField label="Marca" name="marca" hint="Opcional">
        <UInput v-model="marca" size="lg" class="w-full" placeholder="Campo Verde" />
      </UFormField>
    </div>

    <UFormField
      label="Costo"
      name="costo"
      hint="Opcional"
      :help="`Lo que le cuesta al negocio ${datosDeUnidad(unidad).medida}. No lo ve el cajero.`"
    >
      <CampoDinero v-model="costo" size="lg" etiqueta="Costo" />
    </UFormField>
    <p
      v-if="ganancia"
      class="flex items-center gap-2 rounded-lg p-3 text-sm"
      :class="
        ganancia.ganancia.greaterThan(0) ? 'bg-success/10 text-success' : 'bg-error/10 text-error'
      "
    >
      <UIcon
        :name="ganancia.ganancia.greaterThan(0) ? 'i-lucide-trending-up' : 'i-lucide-trending-down'"
        class="size-4 shrink-0"
      />
      <span>
        {{ ganancia.ganancia.greaterThan(0) ? 'Gana' : 'Pierde' }}
        <strong class="cifra">{{ formatearPesos(ganancia.ganancia.abs()) }}</strong>
        en cada venta ({{ formatearPorcentaje(ganancia.porcentaje.abs()) }} del precio).
      </span>
    </p>

    <UFormField
      v-if="controlaStock && sesion.tiene('inventario')"
      label="Existencias mínimas"
      name="stockMinimo"
      hint="Opcional"
      help="Si bajan de aquí, el producto sale como «Por agotarse»."
    >
      <UInput
        v-model="stockMinimo"
        size="lg"
        class="w-full"
        inputmode="decimal"
        autocomplete="off"
        placeholder="10"
      >
        <template #trailing>
          <span class="text-sm text-muted">{{ datosDeUnidad(unidad).corta }}</span>
        </template>
      </UInput>
    </UFormField>
  </div>
</template>
