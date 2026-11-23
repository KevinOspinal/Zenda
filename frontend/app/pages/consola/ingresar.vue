<!--
  Ingreso a la consola de Zenda: correo y contraseña de una cuenta de Zenda, sin NIT (no es un
  negocio). Como en el ingreso de los negocios: si los datos no coinciden, el formulario se
  sacude y la contraseña se borra; si hay demasiados intentos, una cuenta regresiva dice cuánto
  esperar. Si la consola está apagada en el servidor, lo dice.
-->
<script setup>
import { z } from 'zod';

definePageMeta({ layout: 'acceso-consola', publica: true });
useHead({ title: 'Ingresar · Consola de Zenda' });

const consola = useSesionConsolaStore();

const esquema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('Escribe un correo válido')),
  password: z.string().min(1, 'Escribe tu contraseña'),
});

const datos = reactive({ email: '', password: '' });
const error = ref('');
/** Sacude el formulario cuando los datos no coinciden (solo si se permite el movimiento). */
const sacudiendo = ref(false);

// Cuenta regresiva cuando el backend pide esperar (demasiados intentos).
const segundosDeEspera = ref(0);
/** @type {ReturnType<typeof setInterval> | undefined} */
let cuentaRegresiva;
/** @param {number} segundos */
function esperar(segundos) {
  segundosDeEspera.value = segundos;
  clearInterval(cuentaRegresiva);
  cuentaRegresiva = setInterval(() => {
    segundosDeEspera.value -= 1;
    if (segundosDeEspera.value <= 0) clearInterval(cuentaRegresiva);
  }, 1000);
}
onBeforeUnmount(() => clearInterval(cuentaRegresiva));

async function sacudir() {
  // Se quita y se vuelve a poner para que la animación arranque de nuevo en cada intento.
  sacudiendo.value = false;
  await nextTick();
  sacudiendo.value = true;
}

/** @param {import('@nuxt/ui').FormSubmitEvent<z.output<typeof esquema>>} evento */
async function ingresar(evento) {
  error.value = '';
  try {
    await consola.ingresar(evento.data);
    await navigateTo(INICIO_CONSOLA, { replace: true });
  } catch (fallo) {
    error.value = mensajeDelIngresoAConsola(fallo);
    if (fallo instanceof ErrorApi && fallo.reintentarEnSegundos) {
      esperar(fallo.reintentarEnSegundos);
    }
    // Por seguridad, la contraseña no se deja escrita después de un intento fallido.
    datos.password = '';
    // Una consola apagada no es un error al escribir: no se sacude.
    if (!(fallo instanceof ErrorApi && fallo.status === 404)) sacudir();
  }
}

// Si la sesión se perdió por falta de conexión, se puede reintentar sin escribir nada.
const reintentando = ref(false);
async function reintentarSesion() {
  reintentando.value = true;
  const recuperada = await consola.restaurar({ reintentar: true });
  reintentando.value = false;
  if (recuperada) await navigateTo(INICIO_CONSOLA, { replace: true });
}

const accionesDelAviso = computed(() =>
  consola.motivoCierre === MENSAJE_SIN_CONEXION
    ? [
        {
          label: 'Reintentar',
          icon: 'i-lucide-rotate-cw',
          color: /** @type {const} */ ('warning'),
          variant: /** @type {const} */ ('outline'),
          loading: reintentando.value,
          onClick: reintentarSesion,
        },
      ]
    : [],
);
</script>

<template>
  <div
    class="space-y-6"
    :class="{ 'motion-safe:animate-sacudir': sacudiendo }"
    @animationend="sacudiendo = false"
  >
    <div class="space-y-3">
      <SelloConsola />
      <div class="space-y-1">
        <h1 class="text-3xl font-bold tracking-tight text-highlighted">Ingresa a la consola</h1>
        <p class="text-pretty text-muted">
          Con tu cuenta de Zenda. Aquí se manejan los planes de todos los negocios.
        </p>
      </div>
    </div>

    <UAlert
      v-if="consola.motivoCierre && !error"
      color="warning"
      variant="subtle"
      icon="i-lucide-info"
      :title="consola.motivoCierre"
      :actions="accionesDelAviso"
    />

    <UForm :schema="esquema" :state="datos" class="space-y-5" @submit="ingresar">
      <UFormField label="Correo" name="email">
        <UInput
          v-model="datos.email"
          type="email"
          size="xl"
          class="w-full"
          autocomplete="username"
          inputmode="email"
          placeholder="tu@zenda.co"
          icon="i-lucide-mail"
          autofocus
        />
      </UFormField>

      <UFormField label="Contraseña" name="password">
        <CampoContrasena v-model="datos.password" />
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
        block
        size="xl"
        loading-auto
        trailing-icon="i-lucide-arrow-right"
        :disabled="segundosDeEspera > 0"
        :label="segundosDeEspera > 0 ? `Espera ${segundosDeEspera} s` : 'Ingresar'"
      />
    </UForm>

    <p class="flex items-start gap-2 border-t border-default pt-5 text-sm text-pretty text-muted">
      <UIcon name="i-lucide-lock" class="mt-0.5 size-4 shrink-0" />
      <span>
        La sesión dura unas horas y se cierra al cerrar esta pestaña. ¿Eres de un negocio?
        <ULink to="/ingresar" class="font-semibold text-primary">Ingresa aquí</ULink>
      </span>
    </p>
  </div>
</template>
