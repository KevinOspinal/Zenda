<!--
  Personalizar el plan del negocio (solo el administrador de Zenda): encender o apagar módulos,
  darle un límite de usuarios (y en SuperZenda, de cajas) propio y un precio acordado. Cada interruptor dice si el módulo
  viene en su plan o si es un ajuste de este negocio (agregado o quitado). Se guarda como
  diferencia con el plan: si después Zenda cambia lo que trae el plan, al negocio le llega sin
  perder sus ajustes. Solo se envía lo que cambió y queda en la auditoría.
  El negocio lo ve al instante en todos sus dispositivos (evento negocio:plan).
-->
<script setup>
import { z } from 'zod';

const props = defineProps({
  /** Negocio de GET /negocios/actual, con su `suscripcion` y sus `modulos`. */
  negocio: { type: /** @type {import('vue').PropType<any>} */ (Object), required: true },
});
const emit = defineEmits({
  /** @param {any} _negocio El negocio con el plan personalizado. */
  guardado: (_negocio) => true,
  cancelar: () => true,
});

// El negocio de la sesión o, en la consola, el de la ficha (ver useDestinoDelPlan).
const destino = useDestinoDelPlan();
const catalogo = destino.catalogo;
catalogo.cargar();

/** @type {import('vue').ComputedRef<import('~/utils/suscripcion.js').Suscripcion>} */
const suscripcion = computed(() => props.negocio.suscripcion);
const activos = computed(() => /** @type {string[]} */ (props.negocio.modulos ?? []));
const delPlan = computed(() => modulosDelPlan(activos.value, suscripcion.value.ajustes));
const plan = computed(() => catalogo.planes.find((p) => p.clave === suscripcion.value.plan));

const deSupermercado = computed(() => props.negocio.tipoNegocio === 'supermercado');

const datos = reactive({
  modulos: [...activos.value],
  maxUsuarios: /** @type {string | number} */ (suscripcion.value.ajustes.maxUsuarios ?? ''),
  // Solo SuperZenda: un restaurante no tiene cajas que limitar (sin el campo, no se cambia).
  maxCajas: /** @type {string | number | undefined} */ (
    props.negocio.tipoNegocio === 'supermercado'
      ? (suscripcion.value.ajustes.maxCajas ?? '')
      : undefined
  ),
  precioAcordado: suscripcion.value.ajustes.precioAcordado
    ? montoComoTexto(suscripcion.value.ajustes.precioAcordado)
    : '',
});
const error = ref('');

const esquema = z.object({
  maxUsuarios: z.union([z.string(), z.number()]).refine((valor) => {
    const texto = String(valor).trim();
    if (texto === '') return true;
    const numero = Number(texto);
    return Number.isInteger(numero) && numero >= 1 && numero <= 1000;
  }, 'Escribe un número entero de 1 a 1000, o déjalo vacío'),
  maxCajas: z
    .union([z.string(), z.number()])
    .optional()
    .refine((valor) => {
      const texto = String(valor ?? '').trim();
      if (texto === '') return true;
      const numero = Number(texto);
      return Number.isInteger(numero) && numero >= 1 && numero <= 100;
    }, 'Escribe un número entero de 1 a 100, o déjalo vacío'),
  precioAcordado: z
    .string()
    .refine(
      (valor) => valor === '' || esMontoValido(valor),
      'Escribe el precio en pesos, o déjalo vacío',
    ),
});

/** Apariencia de la marca de cada interruptor según cómo queda el módulo. */
const MARCAS = Object.freeze({
  del_plan: { label: 'Viene en el plan', color: 'neutral', icon: 'i-lucide-package-check' },
  agregado: { label: 'Agregado', color: 'success', icon: 'i-lucide-circle-plus' },
  quitado: { label: 'Quitado', color: 'warning', icon: 'i-lucide-circle-minus' },
  fuera: null,
});

// Solo los módulos que puede tener su tipo de negocio (un supermercado no tiene domicilios).
const lista = computed(() =>
  modulosDelNicho(props.negocio.tipoNegocio).map((clave) => {
    const encendido = datos.modulos.includes(clave);
    return {
      clave,
      nombre: nombreDelModulo(clave),
      descripcion: catalogo.modulos.find((modulo) => modulo.clave === clave)?.descripcion,
      encendido,
      marca: MARCAS[estadoDelModulo(delPlan.value.includes(clave), encendido)],
    };
  }),
);

/**
 * @param {string} clave
 * @param {boolean} encendido
 */
function cambiarModulo(clave, encendido) {
  datos.modulos = encendido
    ? [...datos.modulos, clave]
    : datos.modulos.filter((modulo) => modulo !== clave);
}

/** Lo que trae el plan, para los campos vacíos: "El del plan: 10". */
const limiteDelPlan = computed(() => {
  if (!plan.value) return 'El del plan';
  return plan.value.maxUsuarios === null
    ? 'El del plan: ilimitados'
    : `El del plan: ${plan.value.maxUsuarios}`;
});
const cajasDelPlanElegido = computed(() => {
  if (!plan.value) return 'El del plan';
  return (plan.value.maxCajas ?? null) === null
    ? 'El del plan: ilimitadas'
    : `El del plan: ${plan.value.maxCajas}`;
});
const precioDelPlan = computed(() => {
  if (!plan.value) return 'el del plan';
  const anual = suscripcion.value.cicloPago === 'anual';
  return `${formatearPesos(anual ? plan.value.precioAnual : plan.value.precioMensual)} ${anual ? 'al año' : 'al mes'}`;
});

const cambios = computed(() =>
  cambiosDelPlanPersonalizado(
    { modulos: activos.value, ajustes: suscripcion.value.ajustes },
    datos,
  ),
);
const hayCambios = computed(() => Object.keys(cambios.value).length > 0);

async function guardar() {
  error.value = '';
  try {
    emit('guardado', await destino.ajustar(cambios.value));
  } catch (fallo) {
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  }
}
</script>

<template>
  <UForm :schema="esquema" :state="datos" class="space-y-6" @submit="guardar">
    <fieldset class="space-y-2">
      <legend class="mb-2 text-sm font-medium text-highlighted">
        Módulos
        <span class="font-normal text-muted">· plan {{ suscripcion.nombrePlan }}</span>
      </legend>
      <div
        v-for="modulo in lista"
        :key="modulo.clave"
        class="rounded-lg p-3 ring-1 ring-default transition-colors"
        :class="modulo.encendido ? 'bg-default' : 'bg-elevated/40'"
      >
        <!-- La marca va junto al nombre: en el celular la descripción conserva todo el ancho. -->
        <USwitch
          :model-value="modulo.encendido"
          :label="modulo.nombre"
          :description="modulo.descripcion"
          size="lg"
          @update:model-value="(valor) => cambiarModulo(modulo.clave, Boolean(valor))"
        >
          <template #label>
            <span class="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
              {{ modulo.nombre }}
              <UBadge v-if="modulo.marca" v-bind="modulo.marca" variant="subtle" size="sm" />
            </span>
          </template>
        </USwitch>
      </div>
    </fieldset>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField
        label="Límite de usuarios"
        name="maxUsuarios"
        help="Sin contar cocina ni domiciliarios. Vacío: el del plan."
      >
        <UInput
          v-model="datos.maxUsuarios"
          type="number"
          inputmode="numeric"
          min="1"
          max="1000"
          :placeholder="limiteDelPlan"
          size="lg"
          class="w-full"
        />
      </UFormField>
      <UFormField
        v-if="deSupermercado"
        label="Límite de cajas"
        name="maxCajas"
        help="Cajas activas. Vacío: el del plan."
      >
        <UInput
          v-model="datos.maxCajas"
          type="number"
          inputmode="numeric"
          min="1"
          max="100"
          :placeholder="cajasDelPlanElegido"
          size="lg"
          class="w-full"
        />
      </UFormField>
      <UFormField
        label="Precio acordado"
        name="precioAcordado"
        :help="`Por su ciclo. Vacío: ${precioDelPlan}.`"
      >
        <CampoDinero v-model="datos.precioAcordado" size="lg" placeholder="El del plan" />
      </UFormField>
    </div>

    <UAlert
      v-if="cambios.modulos"
      color="info"
      variant="subtle"
      icon="i-lucide-info"
      title="Se aplica al instante"
      description="Lo que apagues sale del menú del negocio, pero no se borra nada: si lo vuelves a encender, todo está como estaba."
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
        label="Guardar"
        :disabled="!hayCambios"
      />
    </div>
  </UForm>
</template>
