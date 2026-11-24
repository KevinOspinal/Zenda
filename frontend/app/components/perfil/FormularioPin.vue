<!--
  El PIN para autorizar en la caja (SuperZenda): el supervisor, el administrador o el dueño lo
  escribe en la caja de un cajero para quitar un producto o cancelar una venta.
  Las reglas copian las del backend: de 4 a 6 dígitos, que no sean todos iguales (0000) ni
  seguidos (1234). Pide la contraseña: quien encuentre la sesión abierta no puede ponerse un PIN.
-->
<script setup>
import { z } from 'zod';

const sesion = useSesionStore();
const toast = useToast();

const esquema = z
  .object({
    contrasena: z.string().min(1, 'Escribe tu contraseña'),
    pin: z
      .string()
      .regex(/^\d{4,6}$/, 'De 4 a 6 dígitos')
      .refine((pin) => !esPinFacilDeAdivinar(pin), 'Muy fácil de adivinar: no uses 0000 ni 1234'),
    confirmacion: z.string(),
  })
  .refine((datos) => datos.confirmacion === datos.pin, {
    path: ['confirmacion'],
    message: 'Los PIN no coinciden',
  });

const datos = reactive({ contrasena: '', pin: '', confirmacion: '' });
const error = ref('');
const tienePin = computed(() => Boolean(sesion.usuario?.tienePin));

async function guardar() {
  error.value = '';
  try {
    await useApi().put('/autorizaciones/pin', { contrasena: datos.contrasena, pin: datos.pin });
    if (sesion.usuario) sesion.usuario.tienePin = true;
    Object.assign(datos, { contrasena: '', pin: '', confirmacion: '' });
    toast.add({
      title: tienePin.value ? 'PIN guardado' : 'PIN creado',
      description: 'Ya puedes autorizar en las cajas con él.',
      icon: 'i-lucide-shield-check',
      color: 'success',
    });
  } catch (fallo) {
    error.value =
      fallo instanceof ErrorApi && fallo.codigo === 'CONTRASENA_INCORRECTA'
        ? 'La contraseña no es correcta.'
        : fallo instanceof ErrorApi
          ? fallo.message
          : MENSAJE_ERROR_GENERICO;
  }
}
</script>

<template>
  <section class="space-y-5 rounded-xl bg-default p-5 ring-1 ring-default">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold text-highlighted">PIN para autorizar en la caja</h2>
        <p class="text-sm text-muted">
          Lo escribes en la caja de un cajero para quitar un producto o cancelar una venta.
        </p>
      </div>
      <UBadge
        :color="tienePin ? 'success' : 'warning'"
        variant="subtle"
        :icon="tienePin ? 'i-lucide-circle-check' : 'i-lucide-circle-alert'"
        :label="tienePin ? 'Creado' : 'Sin crear'"
        class="shrink-0"
      />
    </div>

    <UForm :schema="esquema" :state="datos" class="space-y-4" @submit="guardar">
      <div class="grid gap-4 sm:grid-cols-2">
        <UFormField :label="tienePin ? 'PIN nuevo' : 'PIN'" name="pin">
          <UInput
            v-model="datos.pin"
            type="password"
            inputmode="numeric"
            maxlength="6"
            size="xl"
            class="w-full"
            autocomplete="off"
          />
        </UFormField>
        <UFormField label="Repite el PIN" name="confirmacion">
          <UInput
            v-model="datos.confirmacion"
            type="password"
            inputmode="numeric"
            maxlength="6"
            size="xl"
            class="w-full"
            autocomplete="off"
          />
        </UFormField>
      </div>
      <UFormField label="Tu contraseña" name="contrasena" help="Para confirmar que eres tú.">
        <UInput
          v-model="datos.contrasena"
          type="password"
          size="xl"
          class="w-full"
          autocomplete="current-password"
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

      <UButton
        type="submit"
        size="xl"
        loading-auto
        icon="i-lucide-key-round"
        :label="tienePin ? 'Cambiar PIN' : 'Crear PIN'"
      />
    </UForm>
  </section>
</template>
