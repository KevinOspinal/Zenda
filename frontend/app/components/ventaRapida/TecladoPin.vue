<!--
  Teclado numérico del PIN, para la pantalla táctil de la caja. El PIN también se escribe con el
  teclado físico: el campo de arriba tiene el foco. Cada dígito se ve como un punto.
-->
<script setup>
const props = defineProps({
  /** Dígitos máximos del PIN. */
  maximo: { type: Number, default: 6 },
  deshabilitado: { type: Boolean, default: false },
  /** El campo toma el foco al aparecer (no en una ventana larga donde el PIN va al final). */
  enfocar: { type: Boolean, default: true },
});

const pin = defineModel({ type: String, required: true });

const emit = defineEmits({
  /** Se oprimió Enter o la tecla de confirmar. */
  listo: () => true,
});

const TECLAS = Object.freeze(['1', '2', '3', '4', '5', '6', '7', '8', '9']);

/** @param {string} digito */
function escribir(digito) {
  if (pin.value.length < props.maximo) pin.value += digito;
}

/** El campo solo acepta dígitos (si se pega texto, se limpia). */
watch(pin, (valor) => {
  const limpio = valor.replace(/\D/g, '').slice(0, props.maximo);
  if (limpio !== valor) pin.value = limpio;
});
</script>

<template>
  <div class="space-y-3">
    <UInput
      v-model="pin"
      type="password"
      inputmode="numeric"
      autocomplete="off"
      aria-label="PIN"
      :autofocus="enfocar"
      size="xl"
      :maxlength="maximo"
      :disabled="deshabilitado"
      class="w-full"
      :ui="{ base: 'h-14 text-center text-3xl tracking-[0.5em]' }"
      @keydown.enter.prevent="emit('listo')"
    />
    <div class="grid grid-cols-3 gap-2" aria-hidden="true">
      <UButton
        v-for="tecla in TECLAS"
        :key="tecla"
        :label="tecla"
        color="neutral"
        variant="soft"
        size="xl"
        tabindex="-1"
        class="h-14 justify-center text-xl font-bold"
        :disabled="deshabilitado"
        @click="escribir(tecla)"
      />
      <UButton
        icon="i-lucide-delete"
        color="neutral"
        variant="ghost"
        size="xl"
        tabindex="-1"
        class="h-14 justify-center"
        :disabled="deshabilitado"
        @click="pin = pin.slice(0, -1)"
      />
      <UButton
        label="0"
        color="neutral"
        variant="soft"
        size="xl"
        tabindex="-1"
        class="h-14 justify-center text-xl font-bold"
        :disabled="deshabilitado"
        @click="escribir('0')"
      />
      <UButton
        icon="i-lucide-check"
        size="xl"
        tabindex="-1"
        class="h-14 justify-center"
        :disabled="deshabilitado || pin.length < 4"
        @click="emit('listo')"
      />
    </div>
  </div>
</template>
