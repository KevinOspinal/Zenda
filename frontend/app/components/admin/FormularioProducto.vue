<!--
  Crear o editar un producto del menú: categoría, nombre, descripción, precio (con el
  impuesto incluido), impuesto según el régimen del negocio, sus grupos de opciones
  (término, adiciones...), si controla inventario y si está activo. Las reglas copian las del
  backend; un cambio de precio queda en la auditoría.
  En un supermercado (SuperZenda) no hay opciones, pero sí códigos de barras, unidad de venta,
  PLU, marca, costo y existencias mínimas (CamposDeSupermercado), y si es una tecla rápida de la
  caja (lo que se vende sin código, como el pan).
-->
<script setup>
import { z } from 'zod';

const props = defineProps({
  /** Producto a editar; sin él, se crea uno nuevo. */
  producto: { type: /** @type {import('vue').PropType<any>} */ (Object), default: null },
  categorias: {
    type: /** @type {import('vue').PropType<{ id: string, nombre: string }[]>} */ (Array),
    required: true,
  },
  /** Grupos de opciones del negocio (GET /grupos-opciones), en su orden. */
  grupos: { type: /** @type {import('vue').PropType<any[]>} */ (Array), default: () => [] },
  /** Categoría propuesta para un producto nuevo. */
  categoriaInicial: { type: String, default: '' },
});

const emit = defineEmits({
  /** @param {any} _producto */
  guardado: (_producto) => true,
  cancelar: () => true,
});

const sesion = useSesionStore();
const permitidos = computed(() => impuestosPermitidos(sesion.negocio?.regimenImpuesto));
const esSupermercado = !sesion.esRestaurante;

/** Cantidad opcional con hasta 3 decimales, escrita con coma o punto. */
const cantidadOpcional = z
  .string()
  .trim()
  .refine((valor) => !valor || /^\d{1,9}([.,]\d{1,3})?$/.test(valor), 'Escribe una cantidad');

const esquema = z.object({
  categoriaId: z.string().min(1, 'Elige la categoría'),
  nombre: z.string().trim().min(1, 'Escribe el nombre').max(80),
  descripcion: z.string().trim().max(300),
  precio: z.string().refine((valor) => esMontoValido(valor), 'Escribe el precio en pesos'),
  tipoImpuesto: z.enum(['impoconsumo', 'iva', 'exento']),
  controlaStock: z.boolean(),
  activo: z.boolean(),
  gruposOpciones: z.array(z.string()).max(10, 'Máximo 10 grupos por producto'),
  codigos: z.array(z.string()).max(MAXIMO_CODIGOS),
  plu: z
    .string()
    .trim()
    .refine((valor) => !valor || esPluValido(valor), 'De 1 a 6 dígitos'),
  marca: z.string().trim().max(60),
  costo: z.string().refine((valor) => !valor || esMontoValido(valor), 'Escribe el costo en pesos'),
  stockMinimo: cantidadOpcional,
});

const datos = reactive({
  categoriaId: props.producto?.categoriaId ?? props.categoriaInicial ?? '',
  nombre: props.producto?.nombre ?? '',
  descripcion: props.producto?.descripcion ?? '',
  precio: props.producto ? montoComoTexto(props.producto.precio) : '',
  tipoImpuesto: props.producto?.tipoImpuesto ?? permitidos.value[0],
  // En un supermercado casi todo controla inventario.
  controlaStock: props.producto?.controlaStock ?? esSupermercado,
  activo: props.producto?.activo ?? true,
  gruposOpciones: /** @type {string[]} */ ([...(props.producto?.gruposOpciones ?? [])]),
  codigos: /** @type {string[]} */ ([...(props.producto?.codigos ?? [])]),
  unidad: props.producto?.unidad ?? 'unidad',
  plu: props.producto?.plu ?? '',
  marca: props.producto?.marca ?? '',
  costo: props.producto?.costo ? montoComoTexto(props.producto.costo) : '',
  stockMinimo: props.producto?.stockMinimo ? formatearCantidad(props.producto.stockMinimo) : '',
  teclaRapida: props.producto?.teclaRapida ?? false,
});
const error = ref('');

const opcionesCategoria = computed(() =>
  props.categorias.map((categoria) => ({ value: categoria.id, label: categoria.nombre })),
);
const opcionesImpuesto = computed(() =>
  permitidos.value.map((tipo) => ({
    value: tipo,
    label: TIPOS_IMPUESTO[tipo].etiqueta,
    description: TIPOS_IMPUESTO[tipo].descripcion,
  })),
);
const opcionesGrupos = computed(() =>
  props.grupos.map((grupo) => ({
    value: grupo.id,
    label: grupo.nombre,
    description: `${grupo.minimo > 0 ? 'Obligatorio' : 'Opcional'} · ${describirRegla(grupo)}`,
  })),
);
const cambiaPrecio = computed(
  () =>
    props.producto &&
    esMontoValido(datos.precio) &&
    !aDecimal(datos.precio).equals(props.producto.precio),
);

/** Los datos de supermercado como los recibe el API (vacío es null). */
function datosDeSupermercado() {
  const aGranel = datosDeUnidad(datos.unidad).aGranel;
  return {
    codigos: datos.codigos,
    unidad: datos.unidad,
    // El PLU es de la balanza: solo lo tienen los productos que se pesan.
    plu: aGranel ? datos.plu.trim() || null : null,
    marca: datos.marca.trim() || null,
    costo: datos.costo || null,
    stockMinimo: datos.stockMinimo.trim().replace(',', '.') || null,
    teclaRapida: datos.teclaRapida,
  };
}

async function guardar() {
  error.value = '';
  const cuerpo = {
    categoriaId: datos.categoriaId,
    nombre: datos.nombre,
    precio: datos.precio,
    tipoImpuesto: datos.tipoImpuesto,
    controlaStock: datos.controlaStock,
    activo: datos.activo,
    descripcion: datos.descripcion.trim() || null,
    // En el orden de la lista de grupos: así se muestran al tomar el pedido.
    gruposOpciones: props.grupos
      .map((grupo) => grupo.id)
      .filter((id) => datos.gruposOpciones.includes(id)),
    ...(esSupermercado ? datosDeSupermercado() : {}),
  };
  try {
    const guardado = props.producto
      ? await useApi().patch(`/productos/${props.producto.id}`, cuerpo)
      : await useApi().post('/productos', cuerpo);
    emit('guardado', guardado);
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  }
}
</script>

<template>
  <UForm :schema="esquema" :state="datos" class="space-y-4" @submit="guardar">
    <UFormField label="Categoría" name="categoriaId">
      <USelect v-model="datos.categoriaId" :items="opcionesCategoria" size="lg" class="w-full" />
    </UFormField>
    <UFormField label="Nombre" name="nombre">
      <UInput
        v-model="datos.nombre"
        size="lg"
        class="w-full"
        :placeholder="esSupermercado ? 'Arroz blanco 1 kg' : 'IND Classic Artesanal'"
      />
    </UFormField>
    <UFormField label="Descripción" name="descripcion" hint="Opcional">
      <UTextarea
        v-model="datos.descripcion"
        :rows="2"
        autoresize
        class="w-full"
        :placeholder="
          esSupermercado ? 'Presentación, sabor o empaque' : 'Carne artesanal, queso y vegetales'
        "
      />
    </UFormField>
    <UFormField
      label="Precio"
      name="precio"
      :help="
        esSupermercado && datosDeUnidad(datos.unidad).aGranel
          ? `El de ${datosDeUnidad(datos.unidad).medida}, con el impuesto incluido.`
          : 'El que paga el cliente, con el impuesto incluido.'
      "
    >
      <CampoDinero v-model="datos.precio" etiqueta="Precio" />
    </UFormField>
    <UAlert
      v-if="cambiaPrecio"
      color="info"
      variant="subtle"
      icon="i-lucide-tag"
      title="El cambio de precio queda registrado en la auditoría"
      description="Los pedidos ya tomados conservan el precio con el que se vendieron."
    />
    <UFormField v-if="permitidos.length > 1" label="Impuesto" name="tipoImpuesto">
      <URadioGroup v-model="datos.tipoImpuesto" :items="opcionesImpuesto" variant="card" />
    </UFormField>
    <!-- Un negocio sin factura electrónica no cobra impuestos: no hay nada que elegir. -->
    <p v-else class="flex items-start gap-2 rounded-lg bg-elevated p-3 text-sm text-muted">
      <UIcon name="i-lucide-receipt-text" class="mt-0.5 size-4 shrink-0" />
      Sin impuesto: el negocio no factura electrónicamente (no es responsable de IVA ni del impuesto
      al consumo).
    </p>
    <CamposDeSupermercado
      v-if="esSupermercado"
      v-model:codigos="datos.codigos"
      v-model:unidad="datos.unidad"
      v-model:plu="datos.plu"
      v-model:marca="datos.marca"
      v-model:costo="datos.costo"
      v-model:stock-minimo="datos.stockMinimo"
      :precio="datos.precio"
      :controla-stock="datos.controlaStock"
    />
    <!-- Las opciones (término, adiciones) son de los restaurantes. -->
    <UFormField
      v-if="sesion.esRestaurante"
      label="Opciones al pedirlo"
      name="gruposOpciones"
      :help="
        grupos.length
          ? 'Lo que el mesero elige con el plato: término, adiciones, ingredientes para quitar.'
          : 'Crea grupos como el término o las adiciones en la pestaña Opciones.'
      "
    >
      <UCheckboxGroup
        v-if="grupos.length"
        v-model="datos.gruposOpciones"
        :items="opcionesGrupos"
        variant="card"
      />
    </UFormField>
    <!-- Sin el módulo de inventario no se muestra; el producto conserva lo que tenía. -->
    <USwitch
      v-if="sesion.tiene('inventario')"
      v-model="datos.controlaStock"
      size="lg"
      label="Controla inventario"
      :description="
        esSupermercado
          ? 'Cada venta descuenta de sus existencias.'
          : 'Cada venta descuenta una unidad (por ejemplo, bebidas embotelladas).'
      "
    />
    <USwitch
      v-if="esSupermercado"
      v-model="datos.teclaRapida"
      size="lg"
      label="Tecla rápida en la caja"
      :description="`Para lo que se vende sin código, como el pan: en Vender se agrega con un toque. La caja muestra hasta ${MAXIMO_TECLAS_RAPIDAS}.`"
    />
    <USwitch
      v-model="datos.activo"
      size="lg"
      :label="esSupermercado ? 'Disponible para vender' : 'Disponible en el menú'"
      :description="
        esSupermercado
          ? 'Si lo apagas, no se puede vender.'
          : 'Si lo apagas, no aparece para tomar pedidos.'
      "
    />

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="error"
      role="alert"
    />

    <div class="flex justify-end gap-2">
      <UButton
        color="neutral"
        variant="ghost"
        size="lg"
        label="Cancelar"
        @click="emit('cancelar')"
      />
      <UButton
        type="submit"
        size="lg"
        loading-auto
        icon="i-lucide-check"
        :label="producto ? 'Guardar cambios' : 'Crear producto'"
      />
    </div>
  </UForm>
</template>
