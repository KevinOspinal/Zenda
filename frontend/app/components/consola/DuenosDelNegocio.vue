<!--
  Los dueños activos de un negocio en su ficha de la consola, con su correo para escribirles
  (por ejemplo, para recordarles un pago).
-->
<script setup>
defineProps({
  duenos: {
    type: /** @type {import('vue').PropType<{ nombre: string, email: string }[]>} */ (Array),
    required: true,
  },
});
</script>

<template>
  <section class="space-y-3 rounded-xl bg-default p-5 ring-1 ring-default">
    <h2 class="text-lg font-semibold text-highlighted">
      {{ duenos.length === 1 ? 'Dueño' : 'Dueños' }}
    </h2>
    <p v-if="!duenos.length" class="text-sm text-pretty text-muted">
      No tiene un dueño activo. Su administrador de Zenda lo crea en Usuarios.
    </p>
    <ul v-else class="space-y-3">
      <li v-for="dueno in duenos" :key="dueno.email" class="flex min-w-0 items-center gap-3">
        <AvatarIniciales :nombre="dueno.nombre" :tono="TONOS_DE_ROL.dueno" tamano="md" />
        <div class="min-w-0">
          <p class="truncate font-medium text-highlighted">{{ dueno.nombre }}</p>
          <ULink
            :href="`mailto:${dueno.email}`"
            class="block truncate text-sm text-primary hover:underline"
          >
            {{ dueno.email }}
          </ULink>
        </div>
      </li>
    </ul>
  </section>
</template>
