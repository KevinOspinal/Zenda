// @ts-check
// Datos de ejemplo para desarrollo y para el demo.
//
// Crea tres negocios:
// - "La Industria": comidas rápidas con su menú real, usuarios de todos los roles, 10 mesas y
//   dos domiciliarios (uno con acceso a Zenda).
// - "Cafetería El Trigal": negocio pequeño que sirve para comprobar el aislamiento entre negocios.
// - "Supermercado El Ahorro": un supermercado de SuperZenda (ver src/config/nichos.js), sin
//   mesas ni cocina, con productos de mercado, tres cajas, dos cajeras y sus proveedores.
//
// Uso: npm run db:seed   (necesita SEED_CONTRASENA en el .env)
//
// Es seguro ejecutarlo varias veces: si un negocio ya existe (por su NIT), no lo toca.
// Los NIT, correos y documentos son ficticios.
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { hashearContrasena } from '../src/lib/contrasenas.js';
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import { menuElAhorro } from './datos/menuElAhorro.js';
import { menuLaIndustria } from './datos/menuLaIndustria.js';

/** @typedef {import('../src/lib/negocio.js').TransaccionPrisma} TransaccionPrisma */
/** @typedef {import('./datos/menuLaIndustria.js').CategoriaMenu} CategoriaMenu */
/** @typedef {'administrador_zenda' | 'dueno' | 'administrador' | 'cajero' | 'mesero' | 'cocina'} Rol */
/** @typedef {import('../src/config/nichos.js').TipoNegocio} TipoNegocio */
/** @typedef {import('../src/config/impuestos.js').RegimenImpuesto} RegimenImpuesto */

/**
 * @typedef {object} DatosNegocio
 * @property {string} nombre
 * @property {string} nit
 * @property {string} ciudad
 * @property {{ nombre: string, email: string, rol: Rol }[]} usuarios
 * @property {{ nombre: string, zona: string, capacidad: number }[]} mesas
 * @property {string[]} [cajas] Cajas físicas de un supermercado, en orden (SuperZenda).
 * @property {{ nombre: string, nit?: string, contacto?: string, telefono?: string,
 *   plazoDias?: number, notas?: string }[]} [proveedores] A quién le compra (SuperZenda).
 * @property {{ nombre: string, telefono: string, email?: string }[]} [domiciliarios] Con
 *   `email`, el domiciliario tiene acceso a Zenda (usuario con rol domiciliario).
 * @property {CategoriaMenu[]} menu
 * @property {TipoNegocio} [tipoNegocio] Por defecto, restaurante.
 * @property {string} [plan] Por defecto, el de los negocios nuevos (Restaurante).
 * @property {RegimenImpuesto} [regimenImpuesto] Por defecto, responsable del INC.
 * @property {string} [propinaSugerida] Por defecto, 10 %.
 * @property {{ pesosPorPunto: string, valorDelPunto: string }} [puntos] SuperZenda: las reglas
 *   del programa de puntos por compra. Sin ellas, está apagado.
 */

/** @type {DatosNegocio} */
const LA_INDUSTRIA = {
  nombre: 'La Industria',
  nit: '900111222',
  ciudad: 'Cali',
  usuarios: [
    // La cuenta del equipo de Zenda en el negocio: maneja los usuarios y la facturación.
    { nombre: 'Soporte Zenda', email: 'zenda@laindustria.test', rol: 'administrador_zenda' },
    { nombre: 'Andrés Gómez', email: 'dueno@laindustria.test', rol: 'dueno' },
    { nombre: 'Paola Ríos', email: 'admin@laindustria.test', rol: 'administrador' },
    { nombre: 'Camilo Torres', email: 'cajero@laindustria.test', rol: 'cajero' },
    { nombre: 'Laura Pérez', email: 'laura@laindustria.test', rol: 'mesero' },
    { nombre: 'Juan Díaz', email: 'juan@laindustria.test', rol: 'mesero' },
    // Cuenta compartida de la tableta de la cocina.
    { nombre: 'Cocina', email: 'cocina@laindustria.test', rol: 'cocina' },
  ],
  mesas: [
    ...Array.from({ length: 8 }, (_, i) => ({
      nombre: `Mesa ${i + 1}`,
      zona: 'Salón',
      capacidad: 4,
    })),
    { nombre: 'Terraza 1', zona: 'Terraza', capacidad: 6 },
    { nombre: 'Terraza 2', zona: 'Terraza', capacidad: 6 },
  ],
  domiciliarios: [
    // Entra a Zenda desde su celular y ve sus entregas.
    { nombre: 'Pedro Gómez', telefono: '3001234567', email: 'pedro@laindustria.test' },
    { nombre: 'Sofía Herrera', telefono: '3157654321' },
  ],
  menu: menuLaIndustria,
};

/** @type {DatosNegocio} */
const EL_TRIGAL = {
  nombre: 'Cafetería El Trigal',
  nit: '900333444',
  ciudad: 'Bogotá',
  usuarios: [{ nombre: 'Marta Rojas', email: 'dueno@eltrigal.test', rol: 'dueno' }],
  mesas: [{ nombre: 'Mesa 1', zona: 'Salón', capacidad: 4 }],
  menu: [
    {
      nombre: 'Bebidas calientes',
      productos: [
        { nombre: 'Tinto', precio: '2500' },
        { nombre: 'Café con leche', precio: '4000' },
      ],
    },
    {
      nombre: 'Panadería',
      productos: [
        { nombre: 'Pandebono', precio: '2500' },
        { nombre: 'Buñuelo', precio: '2500' },
      ],
    },
  ],
};

/**
 * Supermercado de SuperZenda: sin mesas, cocina ni meseros. No responsable de IVA por ahora
 * (entrega recibo de venta): el IVA por producto llega en la fase de productos de SuperZenda.
 * @type {DatosNegocio}
 */
const EL_AHORRO = {
  nombre: 'Supermercado El Ahorro',
  nit: '900777888',
  ciudad: 'Medellín',
  tipoNegocio: 'supermercado',
  plan: 'super',
  regimenImpuesto: 'no_responsable',
  propinaSugerida: '0',
  // 1 punto por cada $1.000 pagados; cada punto vale $10 al pagar con puntos.
  puntos: { pesosPorPunto: '1000', valorDelPunto: '10' },
  usuarios: [
    { nombre: 'Soporte Zenda', email: 'zenda@elahorro.test', rol: 'administrador_zenda' },
    { nombre: 'Gloria Restrepo', email: 'dueno@elahorro.test', rol: 'dueno' },
    { nombre: 'Hernán Zapata', email: 'admin@elahorro.test', rol: 'administrador' },
    { nombre: 'Diana Cárdenas', email: 'supervisor@elahorro.test', rol: 'supervisor' },
    { nombre: 'Yuliana Mejía', email: 'caja1@elahorro.test', rol: 'cajero' },
    { nombre: 'Sebastián Ortiz', email: 'caja2@elahorro.test', rol: 'cajero' },
  ],
  mesas: [],
  // Su plan (Super) permite hasta 4: queda una libre para mostrar cómo se agrega.
  cajas: ['Caja 1', 'Caja 2', 'Caja 3'],
  // Datos ficticios: uno de contado y dos que dan crédito.
  proveedores: [
    {
      nombre: 'Distribuidora La Montaña',
      nit: '900000101-1',
      contacto: 'Jorge Arango',
      telefono: '+57 300 000 0101',
      plazoDias: 30,
      notas: 'Granos y abarrotes. Visita los martes.',
    },
    {
      nombre: 'Lácteos del Valle',
      nit: '900000102-2',
      contacto: 'Marcela Ruiz',
      telefono: '+57 300 000 0102',
      plazoDias: 15,
      notas: 'Lácteos y huevos. Entrega lunes, miércoles y viernes.',
    },
    {
      nombre: 'Frutas y Verduras Don Pacho',
      contacto: 'Francisco Gil',
      telefono: '+57 300 000 0103',
      plazoDias: 0,
      notas: 'De contado, todos los días.',
    },
  ],
  menu: menuElAhorro,
  // Clientes frecuentes con puntos acumulados (puntos por compra).
  clientes: [
    {
      tipoDocumento: /** @type {const} */ ('cc'),
      numeroDocumento: '43555123',
      nombre: 'Rosa Elena Pérez',
      telefono: '3104567890',
      puntos: 1250,
    },
    {
      tipoDocumento: /** @type {const} */ ('cc'),
      numeroDocumento: '71222333',
      nombre: 'Don Hernán Restrepo',
      telefono: '3157778899',
      puntos: 320,
    },
  ],
};

/** Clientes ficticios para facturar a nombre de alguien en el demo. */
const CLIENTES_DE_PRUEBA = [
  {
    tipoDocumento: /** @type {const} */ ('cc'),
    numeroDocumento: '1000000001',
    nombre: 'Cliente de Prueba Uno',
    email: 'cliente1@ejemplo.test',
  },
  {
    tipoDocumento: /** @type {const} */ ('nit'),
    numeroDocumento: '800000999',
    nombre: 'Empresa de Prueba S.A.S.',
    email: 'facturas@empresa.test',
  },
];

/**
 * Crea los negocios de ejemplo. Los que ya existen se dejan como están.
 * @param {{ contrasena: string }} opciones Contraseña que tendrán todos los usuarios de ejemplo.
 * @returns {Promise<{ nombre: string, creado: boolean }[]>} Qué negocios se crearon.
 */
export async function sembrarDatos({ contrasena }) {
  // El hash se calcula una vez: argon2 es lento a propósito.
  const passwordHash = await hashearContrasena(contrasena);

  const resultados = [];
  for (const negocio of [LA_INDUSTRIA, EL_TRIGAL, EL_AHORRO]) {
    const creado = await crearNegocio(negocio, passwordHash);
    resultados.push({ nombre: negocio.nombre, creado });
  }
  return resultados;
}

/**
 * Crea un negocio con todos sus datos en una sola transacción: si algo falla, no queda nada a medias.
 * @param {DatosNegocio} datos
 * @param {string} passwordHash
 * @returns {Promise<boolean>} false si el negocio ya existía.
 */
async function crearNegocio(datos, passwordHash) {
  // 1. Si ya existe un negocio con ese NIT, no se toca.
  const existente = await prisma.tenant.findUnique({ where: { nit: datos.nit } });
  if (existente) return false;

  // 2. El id se genera aquí porque hay que fijar el negocio activo antes de crearlo (RLS).
  const tenantId = randomUUID();

  await conNegocio(tenantId, async (tx) => {
    await tx.tenant.create({
      data: {
        id: tenantId,
        nombre: datos.nombre,
        nit: datos.nit,
        ciudad: datos.ciudad,
        tipoNegocio: datos.tipoNegocio,
        plan: datos.plan,
        regimenImpuesto: datos.regimenImpuesto,
        propinaSugerida: datos.propinaSugerida,
        ...datos.puntos,
      },
    });

    // 3. Usuarios, mesas, cajas, proveedores y clientes.
    await tx.usuario.createMany({
      data: datos.usuarios.map((usuario) => ({ ...usuario, tenantId, passwordHash })),
    });
    await tx.mesa.createMany({ data: datos.mesas.map((mesa) => ({ ...mesa, tenantId })) });
    await tx.caja.createMany({
      data: (datos.cajas ?? []).map((nombre, orden) => ({ tenantId, nombre, orden })),
    });
    await tx.proveedor.createMany({
      data: (datos.proveedores ?? []).map((proveedor) => ({ ...proveedor, tenantId })),
    });
    for (const { email, ...domiciliario } of datos.domiciliarios ?? []) {
      // Con correo, primero su usuario (rol domiciliario) y luego el domiciliario vinculado.
      const usuario = email
        ? await tx.usuario.create({
            data: {
              tenantId,
              nombre: domiciliario.nombre,
              email,
              passwordHash,
              rol: 'domiciliario',
            },
          })
        : null;
      await tx.domiciliario.create({
        data: { ...domiciliario, tenantId, usuarioId: usuario?.id },
      });
    }
    await tx.cliente.createMany({
      data: [...CLIENTES_DE_PRUEBA, ...(datos.clientes ?? [])].map((cliente) => ({
        ...cliente,
        tenantId,
      })),
    });

    // 4. Menú: categorías en el orden de la carta y sus productos. Un restaurante
    //    independiente cobra INC del 8 % en todo el consumo; el supermercado de ejemplo no es
    //    responsable de impuestos (ver src/config/impuestos.js).
    const tipoImpuesto = datos.tipoNegocio === 'supermercado' ? 'exento' : 'impoconsumo';
    await crearMenu(tx, tenantId, datos.menu, tipoImpuesto);
  });

  return true;
}

/**
 * Crea las categorías y productos del menú, y el inventario inicial de los que lo controlan.
 * @param {TransaccionPrisma} tx
 * @param {string} tenantId
 * @param {CategoriaMenu[]} menu
 * @param {'impoconsumo' | 'iva' | 'exento'} tipoImpuesto Impuesto de todos los productos.
 */
async function crearMenu(tx, tenantId, menu, tipoImpuesto) {
  for (const [orden, categoria] of menu.entries()) {
    const { id: categoriaId } = await tx.categoria.create({
      data: { tenantId, nombre: categoria.nombre, orden },
    });

    for (const producto of categoria.productos) {
      const creado = await tx.producto.create({
        data: {
          tenantId,
          categoriaId,
          nombre: producto.nombre,
          descripcion: producto.descripcion,
          precio: producto.precio,
          tipoImpuesto,
          controlaStock: producto.controlaStock ?? false,
          stock: producto.stock ?? '0',
          // Datos de supermercado: en los restaurantes quedan vacíos.
          plu: producto.plu,
          unidad: producto.unidad,
          marca: producto.marca,
          costo: producto.costo,
          stockMinimo: producto.stockMinimo,
          teclaRapida: producto.teclaRapida ?? false,
          codigos: {
            create: (producto.codigos ?? []).map((codigo) => ({ tenantId, codigo })),
          },
        },
      });

      // El stock inicial se registra como una compra, para que el inventario cuadre
      // con la suma de sus movimientos.
      if (producto.controlaStock && producto.stock) {
        await tx.movimientoInventario.create({
          data: {
            tenantId,
            productoId: creado.id,
            tipo: 'compra',
            cantidad: producto.stock,
            saldo: producto.stock,
            costoUnitario: producto.costo,
            motivo: 'Existencias iniciales',
          },
        });
      }
    }
  }
}

// ───────────────────────────── Ejecución desde la terminal ─────────────────────────────

/** Solo se ejecuta al correr `npm run db:seed`, no al importar el archivo en las pruebas. */
async function ejecutarDesdeTerminal() {
  const contrasena = z
    .string({ error: 'Falta SEED_CONTRASENA en el .env' })
    .min(8, 'SEED_CONTRASENA debe tener al menos 8 caracteres')
    .parse(process.env.SEED_CONTRASENA);

  const resultados = await sembrarDatos({ contrasena });

  for (const { nombre, creado } of resultados) {
    console.log(creado ? `✔ Creado: ${nombre}` : `• Ya existía, no se modificó: ${nombre}`);
  }
  for (const negocio of [LA_INDUSTRIA, EL_AHORRO]) {
    console.log(
      `\nUsuarios de ${negocio.nombre} (NIT ${negocio.nit}), contraseña = SEED_CONTRASENA:`,
    );
    for (const usuario of negocio.usuarios) {
      console.log(`  ${usuario.rol.padEnd(14)} ${usuario.email}`);
    }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    await ejecutarDesdeTerminal();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
