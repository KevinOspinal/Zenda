<!--
  Panel de la marca en el ingreso y el registro (solo en pantallas grandes): qué es Zenda (o
  SuperZenda, para los supermercados) en una frase, tres beneficios y tarjetas de ejemplo de la
  app que flotan despacio.
  Las tarjetas son una ilustración con datos de ejemplo (por eso van ocultas para los lectores
  de pantalla) y usan los mismos chips de estado que la app. Solo se mueven si el dispositivo
  no pide reducir el movimiento.
-->
<script setup>
const props = defineProps({
  /** Tipo de negocio: Zenda (restaurantes) o SuperZenda (supermercados). */
  nicho: {
    type: /** @type {import('vue').PropType<import('~/utils/nichos.js').TipoNegocio>} */ (String),
    default: 'restaurante',
  },
});

/**
 * Una tarjeta de ejemplo: título, estado, una cifra grande (opcional) y una línea de detalle.
 * @typedef {{ titulo: string, tituloSuave?: boolean, estado: import('~/utils/estados.js').Apariencia,
 *   cifra?: string, detalle: string, iconoDetalle?: string }} TarjetaDeEjemplo
 */

/** Qué se dice de cada marca: para quién es, qué resuelve y tres tarjetas de ejemplo. */
const CONTENIDO = Object.freeze({
  restaurante: {
    paraQuien: 'Para restaurantes y cafeterías',
    explicacion:
      'Mesas, cocina, caja y domicilios en una sola app: en el celular, la tablet o el PC.',
    beneficios: [
      { icono: 'i-lucide-layout-grid', texto: 'Mesas, pedidos y cocina conectados en tiempo real' },
      { icono: 'i-lucide-bike', texto: 'Domicilios con mapa y control del dinero' },
      { icono: 'i-lucide-chart-column', texto: 'Caja con arqueo y reportes al día' },
    ],
    /** @type {TarjetaDeEjemplo[]} */
    tarjetas: [
      { titulo: 'Mesa 4', estado: ESTADOS_COCINA.listo, detalle: '2 × Hamburguesa doble' },
      {
        titulo: 'Mesa 7',
        tituloSuave: true,
        estado: ESTADOS_PEDIDO.pagado,
        cifra: formatearPesos('38000'),
        detalle: `Efectivo · cambio ${formatearPesos('12000')}`,
      },
      {
        titulo: '#15 · Juan',
        estado: ETAPAS_DOMICILIO.en_camino,
        detalle: 'Calle 10 # 5-20',
        iconoDetalle: 'i-lucide-map-pin',
      },
    ],
  },
  supermercado: {
    paraQuien: 'Para supermercados y minimercados',
    explicacion:
      'Varias cajas, inventario y cierres sin descuadres en una sola app: en el PC de la caja, la tablet o el celular.',
    beneficios: [
      { icono: 'i-lucide-scan-barcode', texto: 'Caja rápida con lector de código de barras' },
      { icono: 'i-lucide-package', texto: 'Inventario y compras a proveedores al día' },
      { icono: 'i-lucide-chart-column', texto: 'Cierre por caja y reportes del día' },
    ],
    /** @type {TarjetaDeEjemplo[]} */
    tarjetas: [
      {
        titulo: 'Arroz blanco 1 kg',
        estado: { etiqueta: 'Leído', color: 'info', icono: 'i-lucide-scan-barcode' },
        detalle: `1 × ${formatearPesos('5600')}`,
      },
      {
        titulo: 'Caja 2',
        tituloSuave: true,
        estado: ESTADOS_PEDIDO.pagado,
        cifra: formatearPesos('86400'),
        detalle: `Efectivo · cambio ${formatearPesos('13600')}`,
      },
      {
        titulo: 'Leche entera 1 L',
        estado: { etiqueta: 'Stock bajo', color: 'warning', icono: 'i-lucide-package-minus' },
        detalle: 'Quedan 6 unidades',
        iconoDetalle: 'i-lucide-package',
      },
    ],
  },
});

const contenido = computed(() => CONTENIDO[props.nicho] ?? CONTENIDO.restaurante);
const lema = computed(() => datosDelNicho(props.nicho).lema);

/**
 * Dónde va cada tarjeta y cómo flota (desfasadas para que no se muevan juntas). El contenedor
 * de afuera entra; el de adentro flota.
 */
const POSICIONES = Object.freeze([
  {
    lugar: 'top-0 left-0 motion-safe:[animation-delay:200ms]',
    tarjeta: 'w-60',
  },
  {
    lugar: 'top-14 right-0 motion-safe:[animation-delay:320ms]',
    tarjeta: 'w-56 motion-safe:[animation-delay:-2.5s]',
  },
  {
    lugar: 'bottom-0 left-12 motion-safe:[animation-delay:440ms]',
    tarjeta: 'w-64 motion-safe:[animation-delay:-5s]',
  },
]);
</script>

<template>
  <aside
    class="relative isolate flex-col justify-between gap-10 overflow-hidden bg-primary-900 p-10 text-primary-50 xl:p-14"
  >
    <!-- Fondo: dos brillos suaves y una cuadrícula de puntos que se desvanece (decorativo). -->
    <div aria-hidden="true" class="pointer-events-none absolute inset-0 -z-10">
      <div class="absolute -top-32 -left-24 size-112 rounded-full bg-primary-500/30 blur-3xl" />
      <div
        class="absolute -right-24 -bottom-16 size-104 rounded-full bg-secondary-500/25 blur-3xl"
      />
      <div
        class="absolute inset-0 bg-[radial-gradient(var(--ui-color-primary-200)_1px,transparent_1px)] opacity-15 [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_80%)]"
      />
    </div>

    <LogoZenda :nicho="nicho" sobre-marca class="motion-safe:animate-aparecer" />

    <!-- Qué es la marca. -->
    <div class="max-w-lg space-y-8 motion-safe:animate-aparecer motion-safe:[animation-delay:80ms]">
      <div class="space-y-4">
        <p class="text-sm font-semibold tracking-wide text-primary-200 uppercase">
          {{ contenido.paraQuien }}
        </p>
        <h2 class="text-4xl leading-tight font-bold tracking-tight text-balance xl:text-5xl">
          {{ lema }}
        </h2>
        <p class="text-lg text-pretty text-primary-100">{{ contenido.explicacion }}</p>
      </div>
      <ul class="space-y-3">
        <li
          v-for="beneficio in contenido.beneficios"
          :key="beneficio.icono"
          class="flex items-center gap-3"
        >
          <span
            class="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-50/10 ring-1 ring-primary-50/15"
          >
            <UIcon :name="beneficio.icono" class="size-5" />
          </span>
          <span>{{ beneficio.texto }}</span>
        </li>
      </ul>
    </div>

    <!-- Tarjetas de ejemplo de la app. -->
    <div aria-hidden="true" class="relative h-60 max-w-lg select-none xl:h-64">
      <div
        v-for="(tarjeta, posicion) in contenido.tarjetas"
        :key="tarjeta.titulo"
        class="absolute motion-safe:animate-aparecer"
        :class="POSICIONES[posicion]?.lugar"
      >
        <div
          class="rounded-xl bg-default p-4 shadow-2xl ring-1 ring-default motion-safe:animate-flotar"
          :class="POSICIONES[posicion]?.tarjeta"
        >
          <div class="flex items-center justify-between gap-3">
            <p :class="tarjeta.tituloSuave ? 'text-sm text-muted' : 'font-bold text-highlighted'">
              {{ tarjeta.titulo }}
            </p>
            <ChipEstado :apariencia="tarjeta.estado" tamano="sm" />
          </div>
          <template v-if="tarjeta.cifra">
            <p class="cifra mt-1 text-2xl font-bold text-highlighted">{{ tarjeta.cifra }}</p>
            <p class="cifra text-xs text-muted">{{ tarjeta.detalle }}</p>
          </template>
          <p v-else class="mt-1 flex items-center gap-1.5 text-sm text-muted">
            <UIcon v-if="tarjeta.iconoDetalle" :name="tarjeta.iconoDetalle" class="size-4" />
            {{ tarjeta.detalle }}
          </p>
        </div>
      </div>
    </div>
  </aside>
</template>
