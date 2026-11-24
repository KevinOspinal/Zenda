<!--
  Crear un plan de Zenda o editarlo, desde la consola: nombre, clave, para quién es, precios,
  límite de usuarios (un número o ilimitados) y qué módulos trae.
  - Cada plan es de un tipo de negocio (Zenda o SuperZenda): el plan nuevo es del tipo que se
    está viendo y no cambia después. Solo se ofrecen los módulos de ese tipo.
  - Al crearlo, la clave se sugiere con el nombre mientras no se escriba otra. Después no se
    cambia (la usa el API).
  - Al editarlo, solo se envía lo que cambió. Si el cambio les llega a los negocios que tienen
    el plan (nombre, precios, límite o módulos), primero dice a cuántos y qué cambia, y pide
    confirmarlo. Sus planes personalizados se conservan.
  Las reglas copian las del backend (POST y PATCH /plataforma/planes).
-->
<script setup>
import { z } from 'zod';

/** @typedef {import('~/stores/planesConsola.js').PlanDeLaConsola} PlanDeLaConsola */

const props = defineProps({
  /** El plan a editar; sin él, se crea uno nuevo. */
  plan: {
    type: /** @type {import('vue').PropType<PlanDeLaConsola | null>} */ (Object),
    default: null,
  },
  /** Tipo de negocio del plan nuevo (uno que se edita conserva el suyo). */
  tipoNegocio: {
    type: /** @type {import('vue').PropType<import('~/utils/nichos.js').TipoNegocio>} */ (String),
    default: 'restaurante',
  },
});
const emit = defineEmits({
  /**
   * @param {PlanDeLaConsola} _plan El plan como quedó.
   * @param {number} _llegoA A cuántos negocios les llegó el cambio.
   */
  guardado: (_plan, _llegoA) => true,
  cancelar: () => true,
});

const catalogo = usePlanesConsolaStore();
const datos = reactive(datosDelFormularioDePlan(props.plan, props.tipoNegocio));
const nicho = computed(() => datosDelNicho(datos.tipoNegocio));
const error = ref('');
const formulario = useTemplateRef('formulario');

const esquema = z
  .object({
    nombre: z.string().trim().min(1, 'Escribe el nombre del plan').max(60, 'Máximo 60 caracteres'),
    clave: props.plan
      ? z.string()
      : z
          .string()
          .trim()
          .regex(
            /^[a-z][a-z0-9_]{1,39}$/,
            'De 2 a 40 letras minúsculas sin tildes, números o _, empezando por una letra',
          ),
    descripcion: z.string().trim().max(200, 'Máximo 200 caracteres'),
    precioMensual: z.string().refine(esMontoValido, 'Escribe el precio en pesos'),
    precioAnual: z.string().refine(esMontoValido, 'Escribe el precio en pesos'),
    ilimitados: z.boolean(),
    maxUsuarios: z.union([z.string(), z.number()]),
    cajasIlimitadas: z.boolean(),
    maxCajas: z.union([z.string(), z.number()]),
  })
  .superRefine(({ ilimitados, maxUsuarios, cajasIlimitadas, maxCajas }, contexto) => {
    if (!ilimitados && !esEnteroEntre(maxUsuarios, 1, 1000)) {
      contexto.addIssue({
        code: 'custom',
        path: ['maxUsuarios'],
        message: 'Escribe un número entero de 1 a 1000, o enciende "Usuarios ilimitados"',
      });
    }
    // Solo SuperZenda: cuántas cajas activas puede tener el negocio (como en el API, 1 a 100).
    if (
      datos.tipoNegocio === 'supermercado' &&
      !cajasIlimitadas &&
      !esEnteroEntre(maxCajas, 1, 100)
    ) {
      contexto.addIssue({
        code: 'custom',
        path: ['maxCajas'],
        message: 'Escribe un número entero de 1 a 100, o enciende "Cajas ilimitadas"',
      });
    }
  });

/**
 * Indica si lo escrito en un campo numérico es un entero entre dos valores.
 * @param {string | number} valor
 * @param {number} minimo
 * @param {number} maximo
 */
function esEnteroEntre(valor, minimo, maximo) {
  const texto = String(valor).trim();
  const numero = Number(texto);
  return texto !== '' && Number.isInteger(numero) && numero >= minimo && numero <= maximo;
}

// ── La clave se sugiere con el nombre (solo al crear y mientras no se escriba otra) ──
const claveEscrita = ref(false);
watch(
  () => datos.nombre,
  (nombre) => {
    if (!props.plan && !claveEscrita.value) datos.clave = claveDesdeNombre(nombre);
  },
);
/** @param {string | number} clave */
function escribirClave(clave) {
  datos.clave = String(clave);
  claveEscrita.value = true;
}

// ── El precio anual que se sugiere: 10 meses ──
const anualSugerido = computed(() => precioAnualSugerido(datos.precioMensual));
const sugerirAnual = computed(
  () =>
    anualSugerido.value !== '' &&
    !(esMontoValido(datos.precioAnual) && aDecimal(datos.precioAnual).equals(anualSugerido.value)),
);

// ── Módulos ──
const modulos = computed(() =>
  modulosDelNicho(datos.tipoNegocio).map((clave) => ({
    clave,
    nombre: nombreDelModulo(clave),
    descripcion: catalogo.modulos.find((modulo) => modulo.clave === clave)?.descripcion,
    encendido: datos.modulos.includes(clave),
  })),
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

// ── Qué cambia y a quién le llega ──
const cambios = computed(() => (props.plan ? cambiosDelPlan(props.plan, datos) : null));
const hayCambios = computed(() => !cambios.value || Object.keys(cambios.value).length > 0);
/** A cuántos negocios les llega lo que cambió (0 si no ven el cambio o nadie tiene el plan). */
const llegaA = computed(() =>
  props.plan && cambios.value && cambiaParaLosNegocios(cambios.value) ? props.plan.negocios : 0,
);
const resumen = computed(() =>
  props.plan && cambios.value ? resumenDeCambiosDelPlan(props.plan, cambios.value) : [],
);

/** Antes de guardar un cambio que les llega a los negocios, se confirma. */
const confirmando = ref(false);
// Si se sigue editando, hay que volver a confirmar lo nuevo.
watch(datos, () => (confirmando.value = false), { deep: true });

async function alEnviar() {
  if (llegaA.value > 0 && !confirmando.value) {
    confirmando.value = true;
    return;
  }
  await guardar();
}

async function guardar() {
  error.value = '';
  const api = useApiConsola();
  try {
    const guardado = props.plan
      ? await api.patch(`/plataforma/planes/${props.plan.clave}`, cambios.value)
      : await api.post('/plataforma/planes', planNuevo(datos));
    emit('guardado', guardado, llegaA.value);
  } catch (fallo) {
    confirmando.value = false;
    // La clave es única, también entre los planes archivados: se marca en su campo.
    if (fallo instanceof ErrorApi && fallo.codigo === 'PLAN_YA_EXISTE') {
      formulario.value?.setErrors([{ name: 'clave', message: fallo.message }]);
      return;
    }
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  }
}
</script>

<template>
  <UForm ref="formulario" :schema="esquema" :state="datos" class="space-y-6" @submit="alEnviar">
    <!-- De qué tipo de negocio es: se fija al crearlo. -->
    <p
      class="flex items-center gap-2 rounded-lg bg-elevated/50 px-3 py-2.5 text-sm ring-1 ring-default"
    >
      <UIcon :name="nicho.icono" class="size-4.5 shrink-0 text-primary" />
      <span class="text-toned">
        Plan de <span class="font-semibold text-highlighted">{{ nicho.marca }}</span> ·
        {{ nicho.nombre.toLowerCase() }}
      </span>
    </p>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField label="Nombre" name="nombre">
        <UInput
          v-model="datos.nombre"
          size="lg"
          class="w-full"
          placeholder="Cafetería"
          maxlength="60"
          autocomplete="off"
        />
      </UFormField>
      <UFormField
        label="Clave"
        name="clave"
        :help="
          plan
            ? 'No se cambia: la usa el sistema.'
            : 'Se sugiere con el nombre. Después no se cambia.'
        "
      >
        <UInput
          :model-value="datos.clave"
          size="lg"
          class="w-full"
          :ui="{ base: 'font-mono' }"
          :icon="plan ? 'i-lucide-lock' : 'i-lucide-key-round'"
          :disabled="Boolean(plan)"
          autocapitalize="off"
          spellcheck="false"
          autocomplete="off"
          maxlength="40"
          @update:model-value="escribirClave"
        />
      </UFormField>
    </div>

    <UFormField label="Para quién es" name="descripcion" hint="Opcional">
      <UTextarea
        v-model="datos.descripcion"
        :rows="2"
        autoresize
        class="w-full"
        maxlength="200"
        placeholder="Cafeterías y negocios pequeños"
      />
    </UFormField>

    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField label="Precio mensual" name="precioMensual">
        <CampoDinero v-model="datos.precioMensual" size="lg" placeholder="120.000" />
      </UFormField>
      <UFormField label="Precio anual" name="precioAnual">
        <CampoDinero v-model="datos.precioAnual" size="lg" placeholder="1.200.000" />
        <template #help>
          <UButton
            v-if="sugerirAnual"
            variant="link"
            size="sm"
            class="px-0"
            icon="i-lucide-wand-sparkles"
            :label="`Usar ${MESES_DEL_PRECIO_ANUAL} meses: ${formatearPesos(anualSugerido)}`"
            @click="datos.precioAnual = anualSugerido"
          />
          <span v-else>Por costumbre, {{ MESES_DEL_PRECIO_ANUAL }} meses.</span>
        </template>
      </UFormField>
    </div>

    <fieldset class="space-y-3">
      <legend class="mb-2 text-sm font-medium text-highlighted">Usuarios</legend>
      <div class="rounded-lg p-3 ring-1 ring-default">
        <USwitch
          v-model="datos.ilimitados"
          size="lg"
          label="Usuarios ilimitados"
          :description="
            datos.tipoNegocio === 'restaurante'
              ? 'Sin contar cocina ni domiciliarios, que nunca cuentan.'
              : 'Cuentan los dueños, los administradores y los cajeros.'
          "
        />
      </div>
      <UFormField v-if="!datos.ilimitados" label="Límite de usuarios" name="maxUsuarios">
        <UInput
          v-model="datos.maxUsuarios"
          type="number"
          inputmode="numeric"
          min="1"
          max="1000"
          size="lg"
          class="w-full sm:w-48"
          placeholder="10"
        />
      </UFormField>
    </fieldset>

    <!-- SuperZenda: cuántas cajas activas puede tener el supermercado. -->
    <fieldset v-if="datos.tipoNegocio === 'supermercado'" class="space-y-3">
      <legend class="mb-2 text-sm font-medium text-highlighted">Cajas</legend>
      <div class="rounded-lg p-3 ring-1 ring-default">
        <USwitch
          v-model="datos.cajasIlimitadas"
          size="lg"
          label="Cajas ilimitadas"
          description="Cuentan las cajas activas: las desactivadas no."
        />
      </div>
      <UFormField v-if="!datos.cajasIlimitadas" label="Límite de cajas" name="maxCajas">
        <UInput
          v-model="datos.maxCajas"
          type="number"
          inputmode="numeric"
          min="1"
          max="100"
          size="lg"
          class="w-full sm:w-48"
          placeholder="4"
        />
      </UFormField>
    </fieldset>

    <fieldset class="space-y-2">
      <legend class="mb-2 text-sm font-medium text-highlighted">
        Módulos
        <span class="font-normal text-muted">
          ·
          {{
            datos.tipoNegocio === 'restaurante'
              ? 'mesas, pedidos, cocina, caja y menú vienen siempre'
              : 'caja, ventas y productos vienen siempre'
          }}
        </span>
      </legend>
      <div
        v-for="modulo in modulos"
        :key="modulo.clave"
        class="rounded-lg p-3 ring-1 ring-default transition-colors"
        :class="modulo.encendido ? 'bg-default' : 'bg-elevated/40'"
      >
        <USwitch
          :model-value="modulo.encendido"
          :label="modulo.nombre"
          :description="modulo.descripcion"
          size="lg"
          @update:model-value="(valor) => cambiarModulo(modulo.clave, Boolean(valor))"
        />
      </div>
    </fieldset>

    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="error"
      role="alert"
    />

    <!-- Confirmación: el cambio les llega a los negocios que tienen el plan. -->
    <div
      v-if="confirmando"
      class="space-y-4 rounded-xl bg-warning/10 p-4 ring-1 ring-warning/30"
      role="alert"
    >
      <div class="flex gap-3">
        <UIcon name="i-lucide-store" class="mt-0.5 size-5 shrink-0 text-warning" />
        <div class="space-y-2">
          <p class="font-semibold text-highlighted">
            Esto les llega a {{ cuantosNegocios(llegaA) }}
          </p>
          <ul class="list-disc space-y-1 ps-5 text-sm text-toned">
            <li v-for="frase in resumen" :key="frase">{{ frase }}</li>
          </ul>
          <p class="text-sm text-pretty text-muted">
            Lo ven al instante en todos sus dispositivos. Lo que se acordó con cada uno (su plan
            personalizado) se conserva.
          </p>
        </div>
      </div>
      <div class="flex justify-end gap-2">
        <UButton
          color="neutral"
          variant="ghost"
          size="lg"
          label="Revisar"
          @click="confirmando = false"
        />
        <UButton
          type="submit"
          color="warning"
          size="lg"
          loading-auto
          icon="i-lucide-check"
          label="Sí, guardar"
        />
      </div>
    </div>

    <div v-else class="flex justify-end gap-2">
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
        :label="plan ? 'Guardar' : 'Crear plan'"
        :disabled="!hayCambios"
      />
    </div>
  </UForm>
</template>
