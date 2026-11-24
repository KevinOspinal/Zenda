<!--
  Crear un negocio desde la consola de Zenda: su tipo (Zenda para restaurantes o SuperZenda para
  supermercados), el negocio (nombre, NIT, ciudad y cómo factura), la cuenta de su dueño (con su
  contraseña inicial) y el plan que prueba el primer mes.
  - El tipo se elige al crearlo y no cambia después. Decide los planes que se ofrecen (los de su
    tipo; por defecto, el inicial de ese tipo) y cómo puede facturar: un supermercado no cobra el
    impuesto al consumo de los restaurantes.
  El negocio empieza en prueba; el dueño entra con su correo, su contraseña y el NIT.
  Las reglas copian las del backend (POST /plataforma/negocios). Un NIT repetido se marca en su
  campo.
-->
<script setup>
import { z } from 'zod';

const emit = defineEmits({
  /** @param {any} _ficha La ficha del negocio nuevo. */
  creado: (_ficha) => true,
  cancelar: () => true,
});

const planes = usePlanesConsolaStore();
planes.cargar();

/** Las tarjetas del tipo de negocio. */
const OPCIONES_TIPO = TIPOS_NEGOCIO.map((tipo) => ({
  value: tipo,
  label: datosDelNicho(tipo).marca,
  description: datosDelNicho(tipo).descripcion,
  icono: datosDelNicho(tipo).icono,
}));

const esquema = z.object({
  tipoNegocio: z.enum(TIPOS_NEGOCIO),
  nombre: z.string().trim().min(1, 'Escribe el nombre del negocio').max(120),
  nit: z
    .string()
    .trim()
    .regex(/^\d{5,15}$/, 'Escribe solo los números del NIT, sin puntos ni dígito de verificación'),
  ciudad: z.string().trim().max(80),
  regimenImpuesto: z.enum(['responsable_inc', 'franquicia_iva', 'no_responsable']),
  nombreDueno: z.string().trim().min(1, 'Escribe el nombre del dueño').max(120),
  email: z.string().trim().toLowerCase().pipe(z.email('Escribe un correo válido')),
  contrasena: esquemaContrasenaNueva,
  plan: z.string().min(1, 'Elige el plan que prueba'),
});

const datos = reactive({
  tipoNegocio: /** @type {import('~/utils/nichos.js').TipoNegocio} */ ('restaurante'),
  nombre: '',
  nit: '',
  ciudad: '',
  regimenImpuesto: 'responsable_inc',
  nombreDueno: '',
  email: '',
  contrasena: '',
  plan: '',
});
const error = ref('');
const formulario = useTemplateRef('formulario');

/** Los planes que se ofrecen para el tipo elegido. */
const planesDelTipo = computed(() => planesDelNicho(planes.ofrecidos, datos.tipoNegocio));

// Por defecto prueba el plan inicial de su tipo (como el backend) o, si no se ofrece, el
// primero. Al cambiar de tipo, el plan elegido de antes ya no sirve: se vuelve a elegir.
watchEffect(() => {
  if (planesDelTipo.value.some((plan) => plan.clave === datos.plan)) return;
  const inicial = planesDelTipo.value.find(
    (plan) => plan.clave === PLAN_INICIAL[datos.tipoNegocio],
  );
  datos.plan = (inicial ?? planesDelTipo.value[0])?.clave ?? '';
});

// Cómo puede facturar: el impuesto al consumo (8 %) es de los restaurantes. Un supermercado
// empieza sin factura electrónica; la tarifa de IVA de cada producto se confirma con el
// contador del negocio.
const opcionesRegimen = computed(() =>
  datos.tipoNegocio === 'restaurante'
    ? OPCIONES_REGIMEN
    : OPCIONES_REGIMEN.filter((opcion) => opcion.value !== 'responsable_inc').map((opcion) =>
        opcion.value === 'franquicia_iva'
          ? {
              ...opcion,
              label: 'Factura electrónica con IVA',
              description:
                'Responsable de IVA. La tarifa de cada producto la confirma su contador.',
            }
          : opcion,
      ),
);
watch(
  () => datos.tipoNegocio,
  (tipo) => {
    datos.regimenImpuesto = tipo === 'restaurante' ? 'responsable_inc' : 'no_responsable';
  },
);

const opcionesPlan = computed(() =>
  planesDelTipo.value.map((plan) => ({
    value: plan.clave,
    label: plan.nombre,
    description: `Luego ${formatearPesos(plan.precioMensual)} al mes`,
  })),
);

async function crear() {
  error.value = '';
  try {
    const ficha = await useApiConsola().post('/plataforma/negocios', {
      tipoNegocio: datos.tipoNegocio,
      negocio: {
        nombre: datos.nombre.trim(),
        nit: datos.nit.trim(),
        ciudad: datos.ciudad.trim() || undefined,
        regimenImpuesto: datos.regimenImpuesto,
      },
      dueno: {
        nombre: datos.nombreDueno.trim(),
        email: datos.email.trim().toLowerCase(),
        contrasena: datos.contrasena,
      },
      plan: datos.plan,
    });
    emit('creado', ficha);
  } catch (fallo) {
    // El NIT es único en todo el sistema: se marca en su campo.
    if (fallo instanceof ErrorApi && fallo.codigo === 'NIT_YA_REGISTRADO') {
      formulario.value?.setErrors([{ name: 'nit', message: fallo.message }]);
      return;
    }
    error.value = fallo instanceof ErrorApi ? fallo.message : MENSAJE_ERROR_GENERICO;
  }
}
</script>

<template>
  <UForm ref="formulario" :schema="esquema" :state="datos" class="space-y-7" @submit="crear">
    <fieldset class="space-y-3">
      <legend class="mb-3 flex items-center gap-2 font-semibold text-highlighted">
        <UIcon name="i-lucide-shapes" class="size-4.5 text-primary" />
        Tipo de negocio
      </legend>
      <UFormField name="tipoNegocio" help="Se elige ahora y no cambia después.">
        <URadioGroup
          v-model="datos.tipoNegocio"
          :items="OPCIONES_TIPO"
          variant="card"
          orientation="horizontal"
          class="w-full"
          aria-label="Tipo de negocio"
          :ui="{ fieldset: 'grid gap-2 sm:grid-cols-2', item: 'items-center p-3' }"
        >
          <template #label="{ item }">
            <span class="flex items-center gap-2">
              <UIcon :name="item.icono" class="size-4.5 text-primary" />
              {{ item.label }}
            </span>
          </template>
        </URadioGroup>
      </UFormField>
    </fieldset>

    <fieldset class="space-y-4">
      <legend class="mb-3 flex items-center gap-2 font-semibold text-highlighted">
        <UIcon name="i-lucide-store" class="size-4.5 text-primary" />
        El negocio
      </legend>
      <UFormField label="Nombre" name="nombre">
        <UInput
          v-model="datos.nombre"
          size="lg"
          class="w-full"
          :placeholder="
            datos.tipoNegocio === 'restaurante' ? 'Café La Esquina' : 'Supermercado La Economía'
          "
          autocomplete="off"
        />
      </UFormField>
      <div class="grid gap-4 sm:grid-cols-2">
        <UFormField label="NIT" name="nit" help="Solo números, sin dígito de verificación.">
          <UInput
            v-model="datos.nit"
            size="lg"
            class="w-full"
            inputmode="numeric"
            placeholder="901234567"
            autocomplete="off"
          />
        </UFormField>
        <UFormField label="Ciudad" name="ciudad" hint="Opcional">
          <UInput v-model="datos.ciudad" size="lg" class="w-full" placeholder="Cali" />
        </UFormField>
      </div>
      <UFormField
        label="¿Cómo factura?"
        name="regimenImpuesto"
        help="Si el dueño no está seguro, que lo confirme con su contador."
      >
        <URadioGroup v-model="datos.regimenImpuesto" :items="opcionesRegimen" variant="card" />
      </UFormField>
    </fieldset>

    <fieldset class="space-y-4">
      <legend class="mb-3 flex items-center gap-2 font-semibold text-highlighted">
        <UIcon name="i-lucide-crown" class="size-4.5 text-primary" />
        Su dueño
      </legend>
      <UFormField label="Nombre" name="nombreDueno">
        <UInput v-model="datos.nombreDueno" size="lg" class="w-full" autocomplete="off" />
      </UFormField>
      <UFormField
        label="Correo"
        name="email"
        :help="`Con él ingresará a ${datosDelNicho(datos.tipoNegocio).marca}.`"
      >
        <UInput
          v-model="datos.email"
          type="email"
          size="lg"
          class="w-full"
          icon="i-lucide-mail"
          inputmode="email"
          autocomplete="off"
        />
      </UFormField>
      <UFormField
        label="Contraseña inicial"
        name="contrasena"
        help="Entrégasela en persona. Después la puede cambiar en su Perfil."
      >
        <CampoContrasenaNueva v-model="datos.contrasena" />
      </UFormField>
    </fieldset>

    <fieldset class="space-y-3">
      <legend class="mb-3 flex items-center gap-2 font-semibold text-highlighted">
        <UIcon name="i-lucide-sparkles" class="size-4.5 text-primary" />
        Plan que prueba
      </legend>
      <p class="text-sm text-pretty text-muted">
        El primer mes es de prueba. Después, se registra su pago en la ficha.
      </p>
      <UFormField name="plan">
        <div v-if="planes.estadoCarga === 'cargando'" class="grid gap-2 sm:grid-cols-3">
          <USkeleton v-for="n in 3" :key="n" class="h-16 rounded-lg" />
        </div>
        <UAlert
          v-else-if="planes.estadoCarga === 'error'"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          title="No se pudieron cargar los planes."
          :actions="[{ label: 'Reintentar', onClick: () => planes.cargar() }]"
        />
        <UAlert
          v-else-if="!planesDelTipo.length"
          color="warning"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :title="`${datosDelNicho(datos.tipoNegocio).marca} no tiene planes para ofrecer.`"
          description="Crea uno o vuelve a ofrecer uno archivado en Planes."
        />
        <URadioGroup
          v-else
          v-model="datos.plan"
          :items="opcionesPlan"
          variant="card"
          orientation="horizontal"
          class="w-full"
          aria-label="Plan que prueba"
        />
      </UFormField>
    </fieldset>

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
      <UButton type="submit" size="lg" loading-auto icon="i-lucide-check" label="Crear negocio" />
    </div>
  </UForm>
</template>
