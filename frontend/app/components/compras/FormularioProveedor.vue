<!--
  Crear o editar un proveedor: nombre, NIT, con quién se habla, su teléfono, los días de
  crédito que da y notas. Al editar se puede desactivar: deja de salir para registrar compras,
  pero sus compras se conservan. El nombre no se repite (lo revisa el API).
-->
<script setup>
import { z } from 'zod';

const props = defineProps({
  /** Proveedor que se edita; null para crear uno nuevo. */
  proveedor: {
    type: /** @type {import('vue').PropType<import('~/stores/proveedores.js').Proveedor | null>} */ (
      Object
    ),
    default: null,
  },
});
const emit = defineEmits({
  /** @param {import('~/stores/proveedores.js').Proveedor} _proveedor */
  guardado: (_proveedor) => true,
  cancelar: () => true,
});
const proveedores = useProveedoresStore();

/** Texto opcional: vacío se guarda como "sin dato". */
const opcional = (/** @type {number} */ maximo) =>
  z.string().trim().max(maximo, `Máximo ${maximo} caracteres`);

const esquema = z.object({
  nombre: z.string().trim().min(1, 'Escribe el nombre').max(120, 'Máximo 120 caracteres'),
  nit: z
    .string()
    .trim()
    .regex(/^(\d{5,15}(-\d)?)?$/, 'Solo dígitos, sin puntos (el de verificación después de -)'),
  contacto: opcional(120),
  telefono: z
    .string()
    .trim()
    .regex(/^(\+?[0-9 ]{7,20})?$/, 'Escribe un teléfono válido'),
  plazoDias: z
    .number('Escribe los días')
    .int('Sin decimales')
    .min(0, 'Mínimo 0')
    .max(365, 'Máximo 365'),
  notas: opcional(300),
  activo: z.boolean(),
});

const datos = reactive({
  nombre: props.proveedor?.nombre ?? '',
  nit: props.proveedor?.nit ?? '',
  contacto: props.proveedor?.contacto ?? '',
  telefono: props.proveedor?.telefono ?? '',
  plazoDias: props.proveedor?.plazoDias ?? 0,
  notas: props.proveedor?.notas ?? '',
  activo: props.proveedor?.activo ?? true,
});
const error = ref('');

/** Plazos de siempre, para elegir con un toque. */
const PLAZOS = [0, 8, 15, 30, 45, 60];

async function guardar() {
  error.value = '';
  const vacio = (/** @type {string} */ texto) => texto.trim() || null;
  const cuerpo = {
    nombre: datos.nombre.trim(),
    nit: vacio(datos.nit),
    contacto: vacio(datos.contacto),
    telefono: vacio(datos.telefono),
    plazoDias: datos.plazoDias,
    notas: vacio(datos.notas),
  };
  try {
    const guardado = props.proveedor
      ? await proveedores.actualizar(props.proveedor.id, { ...cuerpo, activo: datos.activo })
      : await proveedores.crear(cuerpo);
    emit('guardado', guardado);
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  }
}
</script>

<template>
  <UForm :schema="esquema" :state="datos" class="space-y-4" @submit="guardar">
    <UFormField label="Nombre" name="nombre" required>
      <UInput
        v-model="datos.nombre"
        size="lg"
        class="w-full"
        autofocus
        placeholder="Por ejemplo, Distribuidora La Montaña"
      />
    </UFormField>
    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField label="NIT" name="nit" hint="Opcional">
        <UInput
          v-model="datos.nit"
          size="lg"
          class="w-full"
          inputmode="numeric"
          placeholder="900123456-7"
        />
      </UFormField>
      <UFormField label="Teléfono" name="telefono" hint="Opcional">
        <UInput
          v-model="datos.telefono"
          type="tel"
          inputmode="tel"
          size="lg"
          class="w-full"
          autocomplete="off"
        />
      </UFormField>
    </div>
    <UFormField label="Con quién se habla" name="contacto" hint="Opcional">
      <UInput v-model="datos.contacto" size="lg" class="w-full" placeholder="El vendedor" />
    </UFormField>
    <UFormField
      label="Días de crédito"
      name="plazoDias"
      help="Una compra a crédito vence a los días que des aquí. 0 = paga de contado."
    >
      <div class="flex flex-wrap items-center gap-2">
        <UButton
          v-for="plazo in PLAZOS"
          :key="plazo"
          :label="plazo === 0 ? 'Contado' : `${plazo} días`"
          :color="datos.plazoDias === plazo ? 'primary' : 'neutral'"
          :variant="datos.plazoDias === plazo ? 'soft' : 'outline'"
          :aria-pressed="datos.plazoDias === plazo"
          @click="datos.plazoDias = plazo"
        />
        <UInputNumber
          v-model="datos.plazoDias"
          :min="0"
          :max="365"
          class="w-32"
          aria-label="Otro número de días"
        />
      </div>
    </UFormField>
    <UFormField label="Notas" name="notas" hint="Opcional">
      <UTextarea
        v-model="datos.notas"
        :rows="2"
        autoresize
        class="w-full"
        maxlength="300"
        placeholder="Días de visita, pedido mínimo…"
      />
    </UFormField>
    <UFormField v-if="proveedor" name="activo">
      <USwitch
        v-model="datos.activo"
        label="Activo"
        description="Si lo desactivas, ya no sale para registrar compras. Sus compras se conservan."
      />
    </UFormField>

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
      <UButton type="submit" size="lg" loading-auto icon="i-lucide-check" label="Guardar" />
    </div>
  </UForm>
</template>
