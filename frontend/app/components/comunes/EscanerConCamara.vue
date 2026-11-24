<!--
  Leer códigos de barras con la cámara del celular, para contar en la góndola sin pistola.
  Usa el lector del navegador (BarcodeDetector: Chrome en Android, Safari reciente); donde no
  existe, el botón no aparece y se usa el campo de escaneo.
  Lee seguido: cada código emite `leido` y la ventana sigue abierta para el siguiente. El mismo
  código no se repite si la cámara sigue apuntándolo (hay que retirarlo o esperar un momento).
-->
<script setup>
defineProps({
  /** Lo que pasó con la última lectura, para mostrarlo sobre la imagen. */
  aviso: {
    type: /** @type {import('vue').PropType<{ tipo: 'exito' | 'error', texto: string } | null>} */ (
      Object
    ),
    default: null,
  },
});

const emit = defineEmits({
  /** @param {string} _codigo */
  leido: (_codigo) => true,
});

/** Códigos de los productos: los de las góndolas y los internos. */
const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];
/** Tiempo para que el mismo código cuente otra vez. */
const ESPERA_MISMO_CODIGO_MS = 1500;
/** Cada cuánto se mira la imagen (más seguido gasta batería sin leer más rápido). */
const CADA_MS = 200;

const disponible = ref(false);
const abierto = ref(false);
const error = ref('');
const video = useTemplateRef('video');

/** @type {MediaStream | null} */
let camara = null;
/** @type {any} */
let detector = null;
/** @type {ReturnType<typeof setInterval> | undefined} */
let reloj;
let ultimo = { codigo: '', en: 0 };

onMounted(async () => {
  const Detector = /** @type {any} */ (globalThis).BarcodeDetector;
  if (!Detector || !navigator.mediaDevices?.getUserMedia) return;
  try {
    const soportados = await Detector.getSupportedFormats();
    const formatos = FORMATOS.filter((formato) => soportados.includes(formato));
    if (!formatos.length) return;
    detector = new Detector({ formats: formatos });
    disponible.value = true;
  } catch {
    // Sin lector: queda el campo de escaneo.
  }
});

watch(abierto, (estaAbierto) => (estaAbierto ? encender() : apagar()));
onBeforeUnmount(apagar);

async function encender() {
  error.value = '';
  try {
    camara = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    });
    await nextTick();
    if (!video.value || !abierto.value) return apagar();
    video.value.srcObject = camara;
    await video.value.play();
    reloj = setInterval(leer, CADA_MS);
  } catch (fallo) {
    const sinPermiso = fallo instanceof DOMException && fallo.name === 'NotAllowedError';
    error.value = sinPermiso
      ? 'El navegador no deja usar la cámara. Permítelo en la configuración del sitio.'
      : 'No pudimos encender la cámara.';
    apagar();
  }
}

function apagar() {
  clearInterval(reloj);
  reloj = undefined;
  camara?.getTracks().forEach((pista) => pista.stop());
  camara = null;
}

let leyendo = false;
async function leer() {
  if (leyendo || !video.value || video.value.readyState < 2) return;
  leyendo = true;
  try {
    const [codigo] = await detector.detect(video.value);
    const valor = codigo?.rawValue?.trim();
    const ahora = Date.now();
    if (valor && (valor !== ultimo.codigo || ahora - ultimo.en > ESPERA_MISMO_CODIGO_MS)) {
      emit('leido', valor);
    }
    if (valor) ultimo = { codigo: valor, en: ahora };
  } catch {
    // Un cuadro que no se pudo leer: se intenta con el siguiente.
  } finally {
    leyendo = false;
  }
}
</script>

<template>
  <template v-if="disponible">
    <UButton
      size="xl"
      color="neutral"
      variant="outline"
      icon="i-lucide-camera"
      class="h-14"
      aria-label="Leer con la cámara"
      @click="abierto = true"
    >
      <span class="hidden sm:inline">Cámara</span>
    </UButton>

    <UModal
      v-model:open="abierto"
      title="Leer con la cámara"
      description="Apunta al código de barras. Cada producto que lea se suma al conteo."
    >
      <template #body>
        <div class="space-y-3">
          <div class="relative aspect-[4/3] overflow-hidden rounded-xl bg-black">
            <video
              ref="video"
              class="size-full object-cover"
              muted
              playsinline
              aria-label="Imagen de la cámara"
            />
            <!-- Guía: dónde poner el código. -->
            <div
              class="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-lg ring-2 ring-white/80"
              aria-hidden="true"
            />
          </div>
          <UAlert
            v-if="error"
            color="error"
            variant="subtle"
            icon="i-lucide-camera-off"
            :title="error"
          />
          <p
            v-else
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
      <template #footer>
        <UButton block size="lg" label="Listo" @click="abierto = false" />
      </template>
    </UModal>
  </template>
</template>
