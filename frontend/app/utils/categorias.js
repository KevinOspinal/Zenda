// @ts-check
// Ícono y tono de color de cada categoría del menú.
//
// Los productos no tienen foto en el API: cada categoría se reconoce por un ícono (según
// palabras de su nombre) y un tono (según su posición en el menú, para que categorías
// vecinas se distingan). Las tarjetas de producto usan la apariencia de su categoría.
// Las palabras sirven para los dos tipos de negocio: los platos de un restaurante y las
// secciones de un supermercado (granos, lácteos, aseo...). Si ninguna coincide, el ícono
// genérico es el de su tipo: cubiertos en un restaurante, una canasta en un supermercado.

/**
 * Reglas para elegir el ícono por palabras del nombre (sin tildes y en minúscula).
 * Gana la primera regla que coincida, por eso las más específicas van primero.
 * Todos los íconos existen en Lucide (verificado en @iconify-json/lucide).
 */
const REGLAS_DE_ICONO = Object.freeze([
  // Secciones de un supermercado. Van primero: "Lácteos y huevos" no es un desayuno y "Aseo
  // personal" no es aseo del hogar.
  { palabras: ['lacteo', 'leche', 'queso'], icono: 'i-lucide-milk' },
  { palabras: ['grano', 'abarrote', 'despensa', 'harina'], icono: 'i-lucide-wheat' },
  { palabras: ['aseo personal', 'cuidado personal', 'higiene'], icono: 'i-lucide-bath' },
  { palabras: ['aseo', 'limpieza', 'hogar'], icono: 'i-lucide-spray-can' },
  { palabras: ['fruta', 'verdura', 'fruver'], icono: 'i-lucide-apple' },
  { palabras: ['mecato', 'snack', 'galleta'], icono: 'i-lucide-cookie' },
  { palabras: ['salchipapa', 'papas', 'papa ', 'frita'], icono: 'i-lucide-popcorn' },
  { palabras: ['hamburguesa', 'burger'], icono: 'i-lucide-hamburger' },
  { palabras: ['perro', 'hot dog', 'hotdog'], icono: 'i-lucide-sandwich' },
  { palabras: ['asado', 'parrilla', 'carne', 'churrasco', 'picada'], icono: 'i-lucide-beef' },
  { palabras: ['pollo', 'alita', 'nugget'], icono: 'i-lucide-drumstick' },
  { palabras: ['pescado', 'marisco', 'ceviche'], icono: 'i-lucide-fish' },
  { palabras: ['pizza'], icono: 'i-lucide-pizza' },
  { palabras: ['sandwich', 'sanduche', 'wrap'], icono: 'i-lucide-sandwich' },
  { palabras: ['ensalada'], icono: 'i-lucide-salad' },
  { palabras: ['sopa', 'caldo', 'sancocho'], icono: 'i-lucide-soup' },
  { palabras: ['desayuno', 'huevo', 'calentado'], icono: 'i-lucide-egg-fried' },
  { palabras: ['arepa', 'empanada', 'panaderia', 'bunuelo'], icono: 'i-lucide-croissant' },
  { palabras: ['helado'], icono: 'i-lucide-ice-cream-cone' },
  { palabras: ['postre', 'torta', 'dulce'], icono: 'i-lucide-cake-slice' },
  // Las bebidas con alcohol van antes que el café: "Vinos tintos" no es un tinto (café).
  { palabras: ['cerveza'], icono: 'i-lucide-beer' },
  { palabras: ['vino'], icono: 'i-lucide-wine' },
  { palabras: ['coctel', 'licor', 'trago'], icono: 'i-lucide-martini' },
  { palabras: ['cafe', 'tinto', 'capuchino', 'cappuccino'], icono: 'i-lucide-coffee' },
  { palabras: ['jugo', 'limonada', 'batido', 'malteada'], icono: 'i-lucide-citrus' },
  { palabras: ['bebida', 'gaseosa', 'refresco', 'agua'], icono: 'i-lucide-cup-soda' },
  { palabras: ['combo'], icono: 'i-lucide-layers' },
  { palabras: ['promo'], icono: 'i-lucide-badge-percent' },
  { palabras: ['adicion', 'extra', 'acompanamiento'], icono: 'i-lucide-circle-plus' },
  { palabras: ['entrada'], icono: 'i-lucide-utensils-crossed' },
]);

/** Ícono cuando ninguna regla coincide (en un restaurante). */
export const ICONO_CATEGORIA_GENERICA = 'i-lucide-utensils';
/** Ícono cuando ninguna regla coincide en un supermercado. */
export const ICONO_CATEGORIA_SUPERMERCADO = 'i-lucide-shopping-basket';

/**
 * Tonos decorativos de las categorías. Son distintos de los colores con significado
 * (verde = listo, ámbar = atención, rojo = error) para no confundir.
 * Las clases van completas para que Tailwind las encuentre al revisar el código.
 */
export const TONOS_DE_CATEGORIA = Object.freeze([
  { fondo: 'bg-orange-100 dark:bg-orange-500/15', texto: 'text-orange-700 dark:text-orange-300' },
  { fondo: 'bg-cyan-100 dark:bg-cyan-500/15', texto: 'text-cyan-700 dark:text-cyan-300' },
  { fondo: 'bg-violet-100 dark:bg-violet-500/15', texto: 'text-violet-700 dark:text-violet-300' },
  { fondo: 'bg-lime-100 dark:bg-lime-500/15', texto: 'text-lime-700 dark:text-lime-300' },
  { fondo: 'bg-pink-100 dark:bg-pink-500/15', texto: 'text-pink-700 dark:text-pink-300' },
  { fondo: 'bg-indigo-100 dark:bg-indigo-500/15', texto: 'text-indigo-700 dark:text-indigo-300' },
  { fondo: 'bg-yellow-100 dark:bg-yellow-500/15', texto: 'text-yellow-700 dark:text-yellow-300' },
  {
    fondo: 'bg-fuchsia-100 dark:bg-fuchsia-500/15',
    texto: 'text-fuchsia-700 dark:text-fuchsia-300',
  },
]);

/**
 * Pasa un texto a minúsculas y sin tildes: "Adiciones Á" → "adiciones a".
 * @param {string} texto
 */
function normalizar(texto) {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/**
 * Ícono de una categoría según su nombre.
 * @param {string} nombre
 * @param {string} [tipo] El tipo del negocio, para el ícono genérico (sin él, restaurante).
 */
export function iconoDeCategoria(nombre, tipo = 'restaurante') {
  // El espacio final permite reglas como "papa " que no coinciden con "papaya".
  const texto = `${normalizar(nombre)} `;
  const regla = REGLAS_DE_ICONO.find((r) => r.palabras.some((palabra) => texto.includes(palabra)));
  if (regla) return regla.icono;
  return tipo === 'supermercado' ? ICONO_CATEGORIA_SUPERMERCADO : ICONO_CATEGORIA_GENERICA;
}

/**
 * Apariencia completa de una categoría: ícono por su nombre y tono por su posición.
 * @param {string} nombre
 * @param {number} posicion Lugar de la categoría en el menú (0, 1, 2...).
 * @param {string} [tipo] El tipo del negocio (sin él, restaurante).
 * @returns {{ icono: string, fondo: string, texto: string }}
 */
export function aparienciaDeCategoria(nombre, posicion, tipo = 'restaurante') {
  const indice = Math.abs(Math.trunc(posicion)) % TONOS_DE_CATEGORIA.length;
  return { icono: iconoDeCategoria(nombre, tipo), ...TONOS_DE_CATEGORIA[indice] };
}
