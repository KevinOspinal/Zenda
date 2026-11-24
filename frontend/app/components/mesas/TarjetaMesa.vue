<!--
  Tarjeta de una mesa en el mapa. Toda la tarjeta es un botón grande, de fondo tranquilo: el
  color del estado va solo en el plano, en el punto del estado y en el pie.

  - Arriba (EncabezadoMesa), el nombre, quién la atiende y el estado con cuánto lleva.
  - En el centro (PlanoMesa), la mesa vista desde arriba con sus sillas y sus platos, sobre una
    cuadrícula de puntos del color de su estado. En la mesa, una ficha: "+" para empezar un
    pedido (un candado si la caja está cerrada), la campana si hay platos listos o el check si
    ya pagó. Ocupada sin más, los platos ya lo dicen.
  - Si está ocupada: el total (o «Pagada» si ya se cobró y espera sus platos) y cómo va la
    cocina (BarraCocina).
  - Abajo (PieMesa), lo más importante que pasa en ella (ver avisoDeLaMesa).

  Movimiento:
  - Al tocarla, una onda del color del estado sale desde el dedo y la tarjeta se hunde (con
    una vibración leve en el celular). Al pasar el mouse, se eleva y la mesa crece.
  - Con platos listos, una luz da la vuelta al borde y el punto del estado late.
  - Un cambio en vivo (`resaltada`) saca una onda desde el borde. Si la pantalla ya cargó
    (`conEfectos`), los cambios de estado traen además su efecto en el plano (ver
    efectoDelCambioDeMesa): ondas de campana al llegar platos listos y un brillo de mesa limpia
    al liberarse.
  - La mesa de la vista rápida (`seleccionada`) lleva un marco índigo: es un contorno
    (outline), que no choca con el anillo ni con la luz del borde.
  Con "reducir movimiento", nada se desplaza: solo cambian los colores y la opacidad.
-->
<script setup>
/**
 * Mesa tal como la envía el API (GET /mesas).
 * @typedef {{ id: string, nombre: string, zona?: string | null, capacidad: number,
 *   estado: 'libre' | 'ocupada' }} Mesa
 */

const props = defineProps({
  mesa: { type: /** @type {import('vue').PropType<Mesa>} */ (Object), required: true },
  /** La mesa tiene platos listos para llevar. */
  tienePlatosListos: { type: Boolean, default: false },
  /** Minutos desde que se abrió su pedido (solo si está ocupada). */
  minutosAbierta: { type: Number, default: null },
  /** Total actual de su pedido, en pesos (texto del API). */
  total: { type: String, default: null },
  /** Ya se cobró: la mesa sigue ocupada hasta que se entreguen sus platos. */
  pagada: { type: Boolean, default: false },
  /** Cambió hace un instante por un evento en vivo. */
  resaltada: { type: Boolean, default: false },
  /** Platos de su pedido en cada paso de la cocina (ver avanceDeCocina). */
  avance: {
    type: /** @type {import('vue').PropType<import('~/utils/mesas.js').AvanceDeCocina | null>} */ (
      Object
    ),
    default: null,
  },
  /** Minutos que llevan esperando la cocina sus platos (ver minutosEsperandoCocina). */
  minutosEsperando: { type: Number, default: null },
  /** Su pedido tiene productos que no se han enviado a la cocina. */
  sinEnviar: { type: Boolean, default: false },
  /** Nombre de quien tomó el pedido. */
  mesero: { type: String, default: null },
  /** Es la mesa que se ve en la vista rápida. */
  seleccionada: { type: Boolean, default: false },
  /** No se puede empezar un pedido aquí (la caja está cerrada). */
  bloqueada: { type: Boolean, default: false },
  /**
   * La pantalla ya cargó: un cambio de estado desde ahora es en vivo y se muestra con su
   * efecto. Mientras carga, los pedidos llegan después que las mesas y cambian su estado de
   * golpe: eso no es un cambio que haya que celebrar.
   */
  conEfectos: { type: Boolean, default: false },
});

const emit = defineEmits({
  /** @param {Mesa} _mesa */
  seleccionar: (_mesa) => true,
});

const preferencias = usePreferenciasStore();
const { vibrate, isSupported: puedeVibrar } = useVibrate({ pattern: [12] });
const { ondas, alPresionar } = useOndasDeToque();

const estadoVisual = computed(() => estadoVisualDeMesa(props.mesa.estado, props.tienePlatosListos));
const urgente = computed(() => esperaMucho(props.minutosEsperando));
const aviso = computed(() =>
  avisoDeLaMesa({
    estado: estadoVisual.value,
    bloqueada: props.bloqueada,
    sinEnviar: props.sinEnviar,
    minutosEsperando: props.minutosEsperando,
    avance: props.avance,
  }),
);

/** Ícono de la ficha del centro de la mesa; ocupada sin más no lleva (están los platos). */
const icono = computed(() => {
  if (estadoVisual.value === 'libre') return props.bloqueada ? 'i-lucide-lock' : 'i-lucide-plus';
  if (estadoVisual.value === 'con_platos_listos') return 'i-lucide-bell-ring';
  return props.pagada ? 'i-lucide-circle-check' : '';
});

/** Efecto del último cambio de estado en vivo; se quita cuando termina de verse. */
const efecto = ref(/** @type {{ tipo: 'listos' | 'liberada', clave: number } | null} */ (null));
const DURACION_EFECTO_MS = 1300;
watch(estadoVisual, (nuevo, anterior) => {
  const tipo = props.conEfectos ? efectoDelCambioDeMesa(anterior, nuevo) : null;
  if (!tipo) return;
  const clave = Date.now();
  efecto.value = { tipo, clave };
  setTimeout(() => {
    if (efecto.value?.clave === clave) efecto.value = null;
  }, DURACION_EFECTO_MS);
});

// Colores por estado. Clases completas para que Tailwind las encuentre.
const ANILLO = Object.freeze({
  libre: 'ring-default hover:ring-success/50',
  ocupada: 'ring-default hover:ring-warning/50',
  con_platos_listos: 'ring-info/40',
});
const COLOR_DE_LA_ONDA = Object.freeze({
  libre: 'bg-success/20',
  ocupada: 'bg-warning/20',
  con_platos_listos: 'bg-info/20',
});

/**
 * Resumen para lectores de pantalla, por ejemplo: "Mesa 4, Ocupada, 32 min, $ 38.000,
 * 2 de 5 platos servidos, atiende Laura".
 */
const descripcionAccesible = computed(() =>
  [
    props.mesa.nombre,
    ESTADOS_MESA[estadoVisual.value].etiqueta,
    props.minutosAbierta !== null ? duracionCorta(props.minutosAbierta) : null,
    props.pagada ? 'Pagada' : null,
    props.total ? formatearPesos(props.total) : null,
    props.sinEnviar ? 'sin enviar a cocina' : null,
    props.minutosEsperando !== null && urgenciaDeEspera(props.minutosEsperando).nivel !== 'normal'
      ? `esperando la cocina ${duracionCorta(props.minutosEsperando)}`
      : null,
    props.avance?.total
      ? `${props.avance.entregado} de ${props.avance.total} platos servidos`
      : null,
    props.mesero ? `atiende ${props.mesero}` : null,
  ]
    .filter(Boolean)
    .join(', '),
);

function tocar() {
  if (preferencias.vibracion && puedeVibrar.value) vibrate();
  emit('seleccionar', props.mesa);
}
</script>

<template>
  <button
    type="button"
    class="group relative flex flex-col rounded-2xl bg-default text-left shadow-xs ring-1 transition-[box-shadow,translate,scale] duration-200 ease-out hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:scale-[0.97] motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none"
    :class="[
      urgente ? 'ring-error/50' : ANILLO[estadoVisual],
      estadoVisual === 'con_platos_listos' && 'luz-que-gira',
      seleccionada && 'shadow-lg outline-2 outline-primary',
    ]"
    :aria-label="descripcionAccesible"
    @pointerdown="alPresionar"
    @click="tocar"
  >
    <!-- Onda: la mesa acaba de cambiar por un evento en vivo. -->
    <span
      v-if="resaltada"
      aria-hidden="true"
      class="pointer-events-none absolute -inset-px rounded-2xl ring-2 ring-primary motion-safe:animate-onda"
    />

    <span class="flex flex-1 flex-col gap-2 p-3 sm:gap-2.5 sm:p-3.5">
      <EncabezadoMesa
        :nombre="mesa.nombre"
        :capacidad="mesa.capacidad"
        :estado="estadoVisual"
        :mesero="mesero"
        :minutos-abierta="minutosAbierta"
      />

      <PlanoMesa
        :capacidad="mesa.capacidad"
        :estado="estadoVisual"
        :icono="icono"
        :efecto="efecto"
      />

      <span v-if="pagada" class="inline-flex items-center gap-1 text-lg font-bold text-success">
        <UIcon name="i-lucide-circle-check" class="size-5" />
        Pagada
      </span>
      <CifraAnimada
        v-else-if="total"
        :valor="total"
        class="text-lg leading-tight font-bold text-highlighted"
      />

      <BarraCocina v-if="avance?.total && !sinEnviar" :avance="avance" />
    </span>

    <PieMesa :estado="estadoVisual" :aviso="aviso" />

    <!-- Ondas del toque: salen desde el dedo, del color del estado, y cubren la tarjeta. -->
    <span
      class="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl"
      aria-hidden="true"
    >
      <span
        v-for="onda in ondas"
        :key="onda.id"
        class="onda-de-toque absolute rounded-full"
        :class="COLOR_DE_LA_ONDA[estadoVisual]"
        :style="{
          left: `${onda.x}px`,
          top: `${onda.y}px`,
          width: `${onda.tamano}px`,
          height: `${onda.tamano}px`,
        }"
      />
    </span>
  </button>
</template>

<style scoped>
/* La onda del toque crece desde el dedo y se desvanece (dura lo que DURACION_ONDA_MS). */
.onda-de-toque {
  translate: -50% -50%;
  animation: expandir 550ms cubic-bezier(0.2, 0.7, 0.3, 1) forwards;
}
@keyframes expandir {
  from {
    scale: 0;
    opacity: 1;
  }
  to {
    scale: 1;
    opacity: 0;
  }
}

/* Platos listos: una luz azul da la vuelta al borde de la tarjeta. Es un degradado cónico que
   gira (--giro) y una máscara que solo deja ver el borde. */
@property --giro {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}
.luz-que-gira::before {
  content: '';
  pointer-events: none;
  position: absolute;
  inset: -1px;
  padding: 2px;
  border-radius: inherit;
  background: conic-gradient(
    from var(--giro),
    transparent 0turn 0.55turn,
    var(--ui-info) 0.85turn,
    transparent 1turn
  );
  mask:
    linear-gradient(#000 0 0) content-box,
    linear-gradient(#000 0 0);
  mask-composite: exclude;
  animation: girar 3s linear infinite;
}
@keyframes girar {
  to {
    --giro: 360deg;
  }
}
/* Sin movimiento, la luz se queda quieta como un borde azul completo. */
@media (prefers-reduced-motion: reduce) {
  .luz-que-gira::before {
    animation: none;
    background: var(--ui-info);
  }
}
</style>
