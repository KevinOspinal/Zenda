// @ts-check
// Crea una cuenta de Zenda para la consola (/plataforma), o cambia la contraseña o desactiva
// una que ya existe. Se conecta directo a la base porque ninguna ruta del API crea cuentas de
// Zenda: quien tiene una maneja todos los negocios.
//
// Uso, desde la carpeta backend:
//   node scripts/crear-cuenta-zenda.js
//
// - Pide la URL de la base sin mostrarla (o usa la variable DATABASE_URL, si está definida) y
//   muestra solo el servidor y el nombre de la base, para confirmar dónde va a escribir.
// - Pide el correo. Si es nuevo, pide el nombre y la contraseña (sin mostrarla). Si ya existe,
//   pregunta si le cambia la contraseña (y la activa) o si la desactiva; en los dos casos se
//   cierran sus sesiones abiertas.
// - Pide confirmación antes de guardar, y el cambio queda en el historial de la consola.
// - Nunca imprime la URL completa ni contraseñas.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { hashearContrasena } from '../src/lib/contrasenas.js';
import { esquemaContrasenaNueva } from '../src/lib/esquemas.js';
import { ACCIONES_CONSOLA, registrarEnHistorial } from '../src/lib/historialZenda.js';
import { preguntar, preguntarOculto } from './terminal.js';

/** Para el historial: de dónde salió el cambio. */
const ORIGEN = 'scripts/crear-cuenta-zenda.js';

const esquemaUrl = z.url({ protocol: /^postgres(ql)?$/ });
const esquemaCorreo = z.string().trim().toLowerCase().pipe(z.email('correo inválido'));
const esquemaNombre = z.string().trim().min(1, 'escribe el nombre').max(120);

/**
 * Valida un dato con su esquema; si no sirve, lanza el primer mensaje de error.
 * @template T
 * @param {z.ZodType<T>} esquema
 * @param {unknown} valor
 * @returns {T}
 */
function validar(esquema, valor) {
  const resultado = esquema.safeParse(valor);
  if (!resultado.success) throw new Error(resultado.error.issues[0].message);
  return resultado.data;
}

/** Pregunta la contraseña dos veces hasta que sea válida y coincida. */
async function preguntarContrasenaNueva() {
  for (;;) {
    const contrasena = await preguntarOculto('Contraseña (mínimo 8, con letras y números): ');
    const valida = esquemaContrasenaNueva.safeParse(contrasena);
    if (!valida.success) {
      console.log(`  La contraseña ${valida.error.issues[0].message}. Intenta otra.`);
      continue;
    }
    if ((await preguntarOculto('Repítela: ')) === contrasena) return contrasena;
    console.log('  No coinciden. Intenta de nuevo.');
  }
}

/**
 * @param {string} texto
 * @returns {Promise<boolean>}
 */
async function confirmar(texto) {
  return (await preguntar(`${texto} (s/n): `)).toLowerCase() === 's';
}

/**
 * Crea la cuenta nueva.
 * @param {PrismaClient} prisma
 * @param {string} email
 */
async function crearCuenta(prisma, email) {
  const nombre = validar(esquemaNombre, await preguntar('Nombre: '));
  const contrasena = await preguntarContrasenaNueva();
  if (!(await confirmar(`\n¿Crear la cuenta de Zenda de ${nombre} (${email})?`))) {
    console.log('No se creó nada.');
    return;
  }

  // El hash va fuera de la transacción: argon2 es lento a propósito.
  const passwordHash = await hashearContrasena(contrasena);
  await prisma.$transaction(async (tx) => {
    const cuenta = await tx.cuentaZenda.create({ data: { nombre, email, passwordHash } });
    // Nadie la creó desde la consola: el registro queda a nombre de la cuenta misma.
    await registrarEnHistorial(tx, cuenta.id, {
      accion: ACCIONES_CONSOLA.CREAR_CUENTA_ZENDA,
      entidad: 'cuentas_zenda',
      entidadId: cuenta.id,
      detalle: { nombre, email, origen: ORIGEN },
    });
  });
  console.log(`\nListo: ${nombre} ya puede ingresar a la consola de Zenda.`);
}

/**
 * Cambia la contraseña (y la activa) o desactiva una cuenta que ya existe. En los dos casos
 * se cierran sus sesiones abiertas.
 * @param {PrismaClient} prisma
 * @param {{ id: string, nombre: string, activa: boolean }} cuenta
 */
async function cambiarCuenta(prisma, cuenta) {
  console.log(
    `\nEse correo ya tiene cuenta: ${cuenta.nombre} (${cuenta.activa ? 'activa' : 'desactivada'}).`,
  );
  const opcion = (
    await preguntar(
      '¿Qué hacer? (c) cambiar la contraseña y activarla, (d) desactivarla, (n) nada: ',
    )
  ).toLowerCase();

  /** @type {import('@prisma/client').Prisma.CuentaZendaUpdateInput} */
  let datos;
  /** @type {Record<string, unknown>} */
  let detalle;
  if (opcion === 'c') {
    const passwordHash = await hashearContrasena(await preguntarContrasenaNueva());
    datos = { passwordHash, activa: true, intentosFallidos: 0, bloqueadaHasta: null };
    detalle = { cambio: 'contrasena', activa: true };
  } else if (opcion === 'd') {
    if (!cuenta.activa) {
      console.log('Ya está desactivada: no hay nada que cambiar.');
      return;
    }
    datos = { activa: false };
    detalle = { cambio: 'desactivar', activa: false };
  } else {
    console.log('No se cambió nada.');
    return;
  }
  if (!(await confirmar('¿Guardar? Se cierran sus sesiones abiertas.'))) {
    console.log('No se cambió nada.');
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.cuentaZenda.update({ where: { id: cuenta.id }, data: datos });
    await tx.sesionZenda.updateMany({
      where: { cuentaId: cuenta.id, revocadaEn: null },
      data: { revocadaEn: new Date() },
    });
    await registrarEnHistorial(tx, cuenta.id, {
      accion: ACCIONES_CONSOLA.CAMBIAR_CUENTA_ZENDA,
      entidad: 'cuentas_zenda',
      entidadId: cuenta.id,
      detalle: { ...detalle, origen: ORIGEN },
    });
  });
  console.log(opcion === 'c' ? '\nListo: contraseña cambiada.' : '\nListo: cuenta desactivada.');
}

/**
 * @param {string} url
 */
async function crearCuentaZenda(url) {
  // 1. Conectarse y mostrar dónde (sin usuario ni contraseña).
  const { hostname, port, pathname } = new URL(validar(esquemaUrl, url));
  console.log(`Base: ${hostname}${port ? `:${port}` : ''}${pathname}`);
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  try {
    // 2. Crear la cuenta, o cambiar la que ya tiene ese correo.
    const email = validar(esquemaCorreo, await preguntar('Correo: '));
    const existente = await prisma.cuentaZenda.findUnique({
      where: { email },
      select: { id: true, nombre: true, activa: true },
    });
    if (existente) await cambiarCuenta(prisma, existente);
    else await crearCuenta(prisma, email);
  } finally {
    await prisma.$disconnect();
  }
}

const url = process.env.DATABASE_URL || (await preguntarOculto('URL de la base: '));
try {
  await crearCuentaZenda(url);
} catch (error) {
  // El mensaje nunca debe mostrar la URL ni su contraseña.
  let mensaje = error instanceof Error ? error.message : String(error);
  mensaje = mensaje.replaceAll(url, '[URL de la base]');
  const clave = URL.canParse(url) ? decodeURIComponent(new URL(url).password) : '';
  if (clave) mensaje = mensaje.replaceAll(clave, '***');
  console.error(`\nNo se pudo terminar: ${mensaje}`);
  process.exitCode = 1;
}
