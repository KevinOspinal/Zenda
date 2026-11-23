<!--
  Crear un negocio desde la consola de Zenda: el negocio (nombre, NIT, ciudad y cómo factura),
  la cuenta de su dueño (con su contraseña inicial) y el plan que prueba el primer mes.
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

const esquema = z.object({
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

// Por defecto prueba Restaurante (como el backend) o, si no se ofrece, el primero.
watchEffect(() => {
  if (datos.plan || !planes.ofrecidos.length) return;
  const restaurante = planes.ofrecidos.find((plan) => plan.clave === 'restaurante');
  datos.plan = (restaurante ?? planes.ofrecidos[0]).clave;
});

const opcionesPlan = computed(() =>
  planes.ofrecidos.map((plan) => ({
    value: plan.clave,
    label: plan.nombre,
    description: `Luego ${formatearPesos(plan.precioMensual)} al mes`,
  })),
);

async function crear() {
  error.value = '';
  try {
    const ficha = await useApiConsola().post('/plataforma/negocios', {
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
          placeholder="Café La Esquina"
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
        <URadioGroup v-model="datos.regimenImpuesto" :items="OPCIONES_REGIMEN" variant="card" />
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
      <UFormField label="Correo" name="email" help="Con él ingresará a Zenda.">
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
