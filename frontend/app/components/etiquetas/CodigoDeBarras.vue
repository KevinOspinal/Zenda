<!--
  El código de barras de una etiqueta, en SVG y en milímetros para que salga nítido en el papel.
  - EAN-13 válido (el de los empaques): como en el producto, con las guardas más largas y los
    números repartidos debajo (ver utils/ean13.js).
  - Lo demás (un PLU, un código propio): Code 128 (ver utils/codigo128.js). Si no cabe en el
    ancho máximo, las barras se angostan un poco.
  Las zonas en blanco de los lados son las que el lector necesita para encontrarlo.
-->
<script setup>
const props = defineProps({
  codigo: { type: String, required: true },
  /** El texto debajo de las barras, si no es el mismo código ("PLU 00002"). */
  texto: { type: String, default: '' },
  /** Alto de las barras en milímetros. */
  alto: { type: Number, default: 5 },
  /** Ancho de un módulo (la barra más delgada) en milímetros. */
  modulo: { type: Number, default: 0.25 },
  /** Lo más ancho que puede quedar, en milímetros (solo para Code 128). */
  anchoMaximo: { type: Number, default: 32 },
});

const FUENTE = "ui-monospace, 'DejaVu Sans Mono', 'Courier New', monospace";
// Zonas en blanco del EAN-13: 11 módulos a la izquierda (ahí va el primer dígito) y 7 a la derecha.
const BLANCO_IZQUIERDA_EAN = 11;
const BLANCO_DERECHA_EAN = 7;
// Zona en blanco de Code 128 a cada lado.
const BLANCO_CODE128 = 10;

/** Todo en módulos: el SVG se escala a milímetros con el ancho del módulo. */
const dibujo = computed(() => {
  try {
    if (esEan13Valido(props.codigo)) return dibujoEan13();
    return dibujoCode128();
  } catch {
    return null;
  }
});

function dibujoEan13() {
  const { barras } = barrasEan13(props.codigo);
  const alto = props.alto / props.modulo;
  const letra = 9;
  // Cada dígito, centrado bajo su bloque de 7 módulos (el primero va en la zona en blanco).
  const digitos = [
    { x: BLANCO_IZQUIERDA_EAN - 2, valor: props.codigo[0], ancla: 'end' },
    ...[...props.codigo.slice(1, 7)].map((valor, indice) => ({
      x: BLANCO_IZQUIERDA_EAN + 3 + indice * 7 + 3.5,
      valor,
      ancla: 'middle',
    })),
    ...[...props.codigo.slice(7)].map((valor, indice) => ({
      x: BLANCO_IZQUIERDA_EAN + 50 + indice * 7 + 3.5,
      valor,
      ancla: 'middle',
    })),
  ];
  return {
    modulo: props.modulo,
    ancho: BLANCO_IZQUIERDA_EAN + 95 + BLANCO_DERECHA_EAN,
    alto: alto + letra,
    letra,
    rectangulos: barras.map((barra) => ({
      x: barra.x + BLANCO_IZQUIERDA_EAN,
      ancho: barra.ancho,
      // Las guardas bajan hasta la mitad de los números, como en los empaques.
      alto: barra.guarda ? alto + letra * 0.55 : alto,
    })),
    textos: digitos.map((digito) => ({ ...digito, y: alto + letra * 0.95 })),
  };
}

function dibujoCode128() {
  const { barras, ancho } = barrasCode128(props.codigo);
  const anchoTotal = ancho + BLANCO_CODE128 * 2;
  const modulo = Math.min(props.modulo, props.anchoMaximo / anchoTotal);
  const alto = props.alto / modulo;
  // La letra mide lo mismo en milímetros aunque el módulo se angoste.
  const letra = 2.2 / modulo;
  return {
    modulo,
    ancho: anchoTotal,
    alto: alto + letra * 1.05,
    letra,
    rectangulos: barras.map((barra) => ({ x: barra.x + BLANCO_CODE128, ancho: barra.ancho, alto })),
    textos: [
      {
        x: anchoTotal / 2,
        y: alto + letra * 0.95,
        valor: props.texto || props.codigo,
        ancla: 'middle',
      },
    ],
  };
}
</script>

<template>
  <svg
    v-if="dibujo"
    class="block"
    :width="`${dibujo.ancho * dibujo.modulo}mm`"
    :height="`${dibujo.alto * dibujo.modulo}mm`"
    :viewBox="`0 0 ${dibujo.ancho} ${dibujo.alto}`"
    role="img"
    :aria-label="`Código ${codigo}`"
  >
    <rect
      v-for="(barra, indice) in dibujo.rectangulos"
      :key="indice"
      :x="barra.x"
      y="0"
      :width="barra.ancho"
      :height="barra.alto"
      fill="#000"
    />
    <text
      v-for="(rotulo, indice) in dibujo.textos"
      :key="`t${indice}`"
      :x="rotulo.x"
      :y="rotulo.y"
      :text-anchor="rotulo.ancla"
      :font-size="dibujo.letra"
      :font-family="FUENTE"
      fill="#000"
    >
      {{ rotulo.valor }}
    </text>
  </svg>
</template>
