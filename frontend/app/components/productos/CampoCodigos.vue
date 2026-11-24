<!--
  Los códigos de barras de un producto. Se escanean con la pistola (que escribe el código y
  oprime Enter) o se escriben a mano; cada uno queda como una ficha que se puede quitar. Enter
  agrega el código y no envía el formulario.
-->
<script setup>
// El UInput toma el id y la etiqueta del UFormField que lo contiene.
const codigos = defineModel({
  type: /** @type {import('vue').PropType<string[]>} */ (Array),
  required: true,
});

const escrito = ref('');
const aviso = ref('');

/** Agrega lo escrito (puede traer varios códigos separados por espacios o comas). */
function agregar() {
  aviso.value = '';
  const nuevos = codigosDelTexto(escrito.value);
  if (!nuevos.length) return;
  const invalido = nuevos.find((codigo) => !esCodigoValido(codigo));
  if (invalido) {
    aviso.value = `"${invalido}" no es un código válido: de 3 a 32 dígitos o letras.`;
    return;
  }
  const sinRepetir = nuevos.filter((codigo) => !codigos.value.includes(codigo));
  if (codigos.value.length + sinRepetir.length > MAXIMO_CODIGOS) {
    aviso.value = `Un producto puede tener hasta ${MAXIMO_CODIGOS} códigos.`;
    return;
  }
  codigos.value = [...codigos.value, ...sinRepetir];
  escrito.value = '';
}

/** @param {string} codigo */
function quitar(codigo) {
  codigos.value = codigos.value.filter((actual) => actual !== codigo);
}
</script>

<template>
  <div class="space-y-2">
    <UInput
      v-model="escrito"
      size="lg"
      class="w-full"
      icon="i-lucide-scan-barcode"
      inputmode="text"
      autocomplete="off"
      placeholder="Escanea o escribe el código"
      :ui="{ base: 'font-mono tabular-nums placeholder:font-sans' }"
      @keydown.enter.prevent="agregar"
      @blur="agregar"
    />
    <p v-if="aviso" class="text-sm text-error" role="alert">{{ aviso }}</p>
    <ul v-if="codigos.length" class="flex flex-wrap gap-2" aria-label="Códigos de barras">
      <li
        v-for="codigo in codigos"
        :key="codigo"
        class="flex items-center gap-1 rounded-lg bg-elevated py-1 ps-2.5 pe-1 font-mono text-sm tabular-nums ring-1 ring-default"
      >
        {{ codigo }}
        <UButton
          color="neutral"
          variant="ghost"
          size="xs"
          icon="i-lucide-x"
          :aria-label="`Quitar el código ${codigo}`"
          @click="quitar(codigo)"
        />
      </li>
    </ul>
  </div>
</template>
