// @ts-check
// Productos de "Supermercado El Ahorro", el supermercado de ejemplo de SuperZenda. Nombres
// genéricos y precios de referencia en pesos (ficticios). Todos controlan inventario, como en
// cualquier supermercado.
//
// Por ahora son productos por unidad. Los códigos de barras, el peso (frutas, verduras y
// carnes) y el IVA por producto llegan en la fase de productos de SuperZenda.

/** @typedef {import('./menuLaIndustria.js').CategoriaMenu} CategoriaMenu */
/** @typedef {import('./menuLaIndustria.js').ProductoMenu} ProductoMenu */

/**
 * Un producto de mercado con su existencia inicial.
 * @param {string} nombre
 * @param {string} precio
 * @param {string} stock
 * @returns {ProductoMenu}
 */
const producto = (nombre, precio, stock) => ({ nombre, precio, controlaStock: true, stock });

/** @type {CategoriaMenu[]} */
export const menuElAhorro = [
  {
    nombre: 'Granos y abarrotes',
    productos: [
      producto('Arroz blanco 500 g', '2900', '120'),
      producto('Arroz blanco 1 kg', '5600', '80'),
      producto('Fríjol rojo 500 g', '6800', '40'),
      producto('Lenteja 500 g', '4200', '45'),
      producto('Azúcar 1 kg', '4900', '60'),
      producto('Sal refinada 1 kg', '2300', '50'),
      producto('Aceite de girasol 1 L', '11900', '36'),
      producto('Pasta spaghetti 500 g', '3800', '70'),
      producto('Harina de maíz 1 kg', '4300', '55'),
      producto('Café molido 250 g', '9800', '30'),
    ],
  },
  {
    nombre: 'Lácteos y huevos',
    productos: [
      producto('Leche entera 1 L', '4600', '96'),
      producto('Leche deslactosada 1 L', '5200', '48'),
      producto('Huevos AA x 12', '13900', '40'),
      producto('Queso campesino 500 g', '12500', '20'),
      producto('Yogur de fresa 1 L', '8900', '24'),
      producto('Mantequilla 250 g', '7600', '18'),
    ],
  },
  {
    nombre: 'Panadería',
    productos: [
      producto('Pan tajado 600 g', '7200', '30'),
      producto('Pan de bono x 6', '6000', '20'),
      producto('Tostadas integrales x 20', '6500', '15'),
    ],
  },
  {
    nombre: 'Bebidas',
    productos: [
      producto('Gaseosa cola 1.5 L', '5900', '48'),
      producto('Agua sin gas 600 ml', '2200', '72'),
      producto('Jugo de naranja 1 L', '6400', '24'),
      producto('Cerveza lata 330 ml', '3400', '96'),
    ],
  },
  {
    nombre: 'Aseo del hogar',
    productos: [
      producto('Detergente en polvo 1 kg', '13500', '25'),
      producto('Jabón lavaloza 500 g', '5400', '30'),
      producto('Papel higiénico x 4', '8900', '40'),
      producto('Blanqueador 1 L', '4800', '28'),
    ],
  },
  {
    nombre: 'Aseo personal',
    productos: [
      producto('Crema dental 100 ml', '6900', '30'),
      producto('Jabón de tocador x 3', '7800', '25'),
      producto('Champú 400 ml', '14900', '18'),
    ],
  },
  {
    nombre: 'Mecato',
    productos: [
      producto('Papas fritas 110 g', '4900', '40'),
      producto('Galletas de chocolate x 6', '5600', '35'),
      producto('Chocolatina 30 g', '2500', '60'),
    ],
  },
];
