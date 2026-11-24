<!--
  El campo de escaneo de la caja rápida. La pistola lectora "escribe" el código y oprime Enter;
  también se escribe a mano un código o un PLU. "3*" antes del código multiplica la cantidad.
  Siempre está listo: al cerrar una ventana vuelve a tener el foco (ver `enfocar`).
  Con el campo vacío, el teclado maneja la venta: ↑ ↓ eligen la línea, + y − cambian su
  cantidad y Suprimir la quita.
-->
<script setup>
defineProps({
  /** Cantidad escrita con "3*" que espera el siguiente producto. */
  cantidadPendiente: { type: String, default: null },
  /** Lo que pasó con el último escaneo, para mostrarlo debajo. */
  aviso: {
    type: /** @type {import('vue').PropType<{ tipo: 'exito' | 'error', texto: string } | null>} */ (
      Object
    ),
    default: null,
  },
  bloqueado: { type: Boolean, default: false },
});

const emit = defineEmits({
  /** @param {string} _texto */
  escaneado: (_texto) => true,
  /** @param {-1 | 1} _paso */
  mover: (_paso) => true,
  sumar: () => true,
  restar: () => true,
  quitar: () => true,
});

const texto = ref('');
const campo = useTemplateRef('campo');

function enviar() {
  const valor = texto.value.trim();
  texto.value = '';
  if (valor) emit('escaneado', valor);
}

/**
 * Las teclas que manejan la venta con el campo vacío. Con texto, se escriben normal.
 * @param {KeyboardEvent} evento
 */
function alOprimir(evento) {
  if (evento.key === 'ArrowUp' || evento.key === 'ArrowDown') {
    evento.preventDefault();
    emit('mover', evento.key === 'ArrowUp' ? -1 : 1);
    return;
  }
  if (texto.value !== '') return;
  /** @type {Record<string, () => void>} */
  const acciones = {
    '+': () => emit('sumar'),
    '-': () => emit('restar'),
    Delete: () => emit('quitar'),
  };
  const accion = acciones[evento.key];
  if (accion) {
    evento.preventDefault();
    accion();
  }
}

/** Devuelve el foco al campo (al cerrar una ventana o tocar una tecla rápida). */
function enfocar() {
  nextTick(() => campo.value?.inputRef?.focus());
}

defineExpose({ enfocar });
onMounted(enfocar);
</script>

<template>
  <div class="space-y-2">
    <form @submit.prevent="enviar">
      <UInput
        ref="campo"
        v-model="texto"
        name="escaneo"
        size="xl"
        icon="i-lucide-scan-barcode"
        placeholder="Escanea o escribe el código"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="enter"
        aria-label="Código del producto"
        :disabled="bloqueado"
        class="w-full"
        :ui="{ base: 'h-14 text-lg font-mono placeholder:font-sans' }"
        @keydown="alOprimir"
      >
        <template v-if="cantidadPendiente" #trailing>
          <UBadge
            color="primary"
            size="lg"
            :label="`× ${formatearCantidad(cantidadPendiente)}`"
            aria-label="Cantidad para el siguiente producto"
          />
        </template>
      </UInput>
    </form>
    <p
      class="flex min-h-6 items-center gap-1.5 text-sm font-medium"
      :class="aviso?.tipo === 'error' ? 'text-error' : 'text-success'"
      aria-live="polite"
    >
      <template v-if="aviso">
        <UIcon
          :name="aviso.tipo === 'error' ? 'i-lucide-circle-alert' : 'i-lucide-circle-check'"
          class="size-4 shrink-0"
        />
        <span class="truncate">{{ aviso.texto }}</span>
      </template>
    </p>
  </div>
</template>
