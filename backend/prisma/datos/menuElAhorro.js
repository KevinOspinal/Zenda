// @ts-check
// Productos de "Supermercado El Ahorro", el supermercado de ejemplo de SuperZenda. Nombres,
// marcas y precios ficticios, de referencia, en pesos. Todos controlan inventario, como en
// cualquier supermercado.
//
// - Los empacados tienen un código de barras EAN-13 inventado (770 9990…, con su dígito de
//   control) para probar la caja con una pistola o escribiéndolo.
// - Las frutas, verduras y carnes se venden por kilo y tienen PLU, el código de la balanza.
// - El costo es lo que le cuesta al negocio, para ver el margen.
//
// El IVA por producto llega cuando se valide con un contador: por ahora el supermercado de
// ejemplo no es responsable de IVA.

/** @typedef {import('./menuLaIndustria.js').CategoriaMenu} CategoriaMenu */
/** @typedef {import('./menuLaIndustria.js').ProductoMenu} ProductoMenu */

/**
 * Un código EAN-13 inventado: 770 (Colombia) + 9990 + el número del producto + el dígito de
 * control. Ningún producto real usa el rango 7709990.
 * @param {number} numero Del 1 al 99999.
 */
export function codigoDeEjemplo(numero) {
  const doce = `7709990${String(numero).padStart(5, '0')}`;
  // Dígito de control del EAN-13: los dígitos en posición par pesan 3 y los impares 1.
  const suma = [...doce].reduce(
    (total, digito, indice) => total + Number(digito) * (indice % 2 === 0 ? 1 : 3),
    0,
  );
  return `${doce}${(10 - (suma % 10)) % 10}`;
}

/** Número del siguiente código de ejemplo. */
let siguienteCodigo = 1;

/**
 * Un producto empacado, con su código de barras, su marca, su costo y su existencia inicial.
 * @param {string} nombre
 * @param {string} marca
 * @param {string} precio
 * @param {string} costo
 * @param {string} stock
 * @returns {ProductoMenu}
 */
const empacado = (nombre, marca, precio, costo, stock) => ({
  nombre,
  marca,
  precio,
  costo,
  stock,
  controlaStock: true,
  stockMinimo: '10',
  codigos: [codigoDeEjemplo(siguienteCodigo++)],
});

/**
 * Un producto que se pesa: precio por kilo, PLU de la balanza y existencias en kilos.
 * @param {string} nombre
 * @param {string} plu
 * @param {string} precio Por kilo.
 * @param {string} costo Por kilo.
 * @param {string} stock Kilos.
 * @returns {ProductoMenu}
 */
const aGranel = (nombre, plu, precio, costo, stock) => ({
  nombre,
  plu,
  precio,
  costo,
  stock,
  unidad: 'kilogramo',
  controlaStock: true,
  stockMinimo: '5',
});

/**
 * Lo que se vende sin código de barras (el pan del día, los huevos sueltos): sale en las teclas
 * rápidas de la caja.
 * @param {string} nombre
 * @param {string} precio
 * @param {string} costo
 * @param {string} stock
 * @returns {ProductoMenu}
 */
const deTeclaRapida = (nombre, precio, costo, stock) => ({
  nombre,
  precio,
  costo,
  stock,
  controlaStock: true,
  stockMinimo: '20',
  teclaRapida: true,
});

/** @type {CategoriaMenu[]} */
export const menuElAhorro = [
  {
    nombre: 'Granos y abarrotes',
    productos: [
      empacado('Arroz blanco 500 g', 'Campo Verde', '2900', '2250', '120'),
      empacado('Arroz blanco 1 kg', 'Campo Verde', '5600', '4350', '80'),
      empacado('Fríjol rojo 500 g', 'Campo Verde', '6800', '5200', '40'),
      empacado('Lenteja 500 g', 'Campo Verde', '4200', '3150', '45'),
      empacado('Azúcar 1 kg', 'Doña Clara', '4900', '3900', '60'),
      empacado('Sal refinada 1 kg', 'Doña Clara', '2300', '1700', '50'),
      empacado('Aceite de girasol 1 L', 'Doña Clara', '11900', '9400', '36'),
      empacado('Pasta spaghetti 500 g', 'La Molienda', '3800', '2850', '70'),
      empacado('Harina de maíz 1 kg', 'La Molienda', '4300', '3300', '55'),
      empacado('Café molido 250 g', 'Tierra Alta', '9800', '7600', '30'),
    ],
  },
  {
    nombre: 'Frutas y verduras',
    productos: [
      aGranel('Banano', '1', '3200', '2100', '40'),
      aGranel('Tomate chonto', '2', '4500', '3000', '35.5'),
      aGranel('Papa pastusa', '3', '2800', '1800', '80'),
      aGranel('Cebolla cabezona', '4', '3900', '2600', '30'),
      aGranel('Limón Tahití', '5', '4200', '2700', '18.25'),
    ],
  },
  {
    nombre: 'Carnes',
    productos: [
      aGranel('Pechuga de pollo', '101', '18900', '14200', '22'),
      aGranel('Carne molida de res', '102', '26900', '20500', '15'),
      aGranel('Costilla de cerdo', '103', '21900', '16400', '12.5'),
    ],
  },
  {
    nombre: 'Lácteos y huevos',
    productos: [
      empacado('Leche entera 1 L', 'La Pradera', '4600', '3700', '96'),
      empacado('Leche deslactosada 1 L', 'La Pradera', '5200', '4150', '48'),
      empacado('Huevos AA x 12', 'Granja Feliz', '13900', '11000', '40'),
      deTeclaRapida('Huevo AA (unidad)', '1200', '950', '200'),
      empacado('Queso campesino 500 g', 'La Pradera', '12500', '9600', '20'),
      empacado('Yogur de fresa 1 L', 'La Pradera', '8900', '6800', '24'),
      empacado('Mantequilla 250 g', 'La Pradera', '7600', '5800', '18'),
    ],
  },
  {
    nombre: 'Panadería',
    productos: [
      deTeclaRapida('Pan francés', '500', '300', '120'),
      deTeclaRapida('Pan aliñado', '800', '500', '80'),
      deTeclaRapida('Croissant', '2500', '1600', '30'),
      empacado('Pan tajado 600 g', 'Horno Real', '7200', '5400', '30'),
      empacado('Pan de bono x 6', 'Horno Real', '6000', '4300', '20'),
      empacado('Tostadas integrales x 20', 'Horno Real', '6500', '4900', '15'),
    ],
  },
  {
    nombre: 'Bebidas',
    productos: [
      empacado('Gaseosa cola 1.5 L', 'Burbuja', '5900', '4500', '48'),
      empacado('Agua sin gas 600 ml', 'Manantial', '2200', '1400', '72'),
      empacado('Jugo de naranja 1 L', 'Manantial', '6400', '4800', '24'),
      empacado('Cerveza lata 330 ml', 'Cebada de Oro', '3400', '2600', '96'),
    ],
  },
  {
    nombre: 'Aseo del hogar',
    productos: [
      empacado('Detergente en polvo 1 kg', 'Limpiatodo', '13500', '10400', '25'),
      empacado('Jabón lavaloza 500 g', 'Limpiatodo', '5400', '4000', '30'),
      empacado('Papel higiénico x 4', 'Suavecito', '8900', '6700', '40'),
      empacado('Blanqueador 1 L', 'Limpiatodo', '4800', '3500', '28'),
    ],
  },
  {
    nombre: 'Aseo personal',
    productos: [
      empacado('Crema dental 100 ml', 'Sonrisa', '6900', '5100', '30'),
      empacado('Jabón de tocador x 3', 'Sonrisa', '7800', '5900', '25'),
      empacado('Champú 400 ml', 'Sonrisa', '14900', '11200', '18'),
    ],
  },
  {
    nombre: 'Mecato',
    productos: [
      empacado('Papas fritas 110 g', 'Crocante', '4900', '3600', '40'),
      empacado('Galletas de chocolate x 6', 'Crocante', '5600', '4200', '35'),
      empacado('Chocolatina 30 g', 'Crocante', '2500', '1800', '60'),
    ],
  },
];
