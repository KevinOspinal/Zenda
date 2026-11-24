// @ts-check
// Funciones de apoyo para las pruebas: crean negocios con usuarios y entregan sus tokens.
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import { hashearContrasena } from '../src/lib/contrasenas.js';
import { firmarTokenAcceso, firmarTokenConsola } from '../src/lib/tokens.js';

/** @typedef {'administrador_zenda' | 'dueno' | 'administrador' | 'cajero' | 'mesero' | 'cocina'} Rol */

/**
 * @typedef {object} NegocioDePrueba
 * @property {string} tenantId
 * @property {Record<Rol, string>} encabezados Encabezado `Authorization` listo para cada rol.
 * @property {Record<Rol, string>} usuarios Id del usuario de cada rol.
 * @property {string | null} cajaId Un supermercado empieza con "Caja 1" (como al crearlo en la
 *   consola); un restaurante no tiene cajas.
 */

/**
 * Crea un negocio con un usuario de cada rol y firma un token de acceso para cada uno.
 * Los tokens se firman directamente (sin pasar por el login) para que las pruebas sean rápidas.
 *
 * El negocio queda en el plan más completo de su tipo (Pro o Super Pro), que trae todos los
 * módulos y no tiene límite de usuarios: así cada prueba prueba su función y no el plan. Las
 * pruebas de los planes piden el suyo.
 *
 * Un supermercado (SuperZenda) no tiene meseros ni cocina: no se crean esos usuarios. Empieza
 * con su "Caja 1".
 *
 * @param {string} nit NIT único para la prueba (los archivos de prueba comparten la base).
 * @param {{ regimenImpuesto?: 'responsable_inc' | 'franquicia_iva' | 'no_responsable',
 *   plan?: string, tipoNegocio?: 'restaurante' | 'supermercado' }} [opciones] plan: la clave de
 *   un plan de su tipo que exista (esencial, restaurante, pro, super_esencial, super, super_pro u
 *   otro creado por la prueba).
 * @returns {Promise<NegocioDePrueba>}
 */
export async function crearNegocioDePrueba(
  nit,
  { regimenImpuesto, tipoNegocio = 'restaurante', plan } = {},
) {
  const esSupermercado = tipoNegocio === 'supermercado';
  const negocio = await prisma.tenant.create({
    data: {
      nombre: `Negocio ${nit}`,
      nit,
      regimenImpuesto,
      tipoNegocio,
      plan: plan ?? (esSupermercado ? 'super_pro' : 'pro'),
      ...(esSupermercado ? { propinaSugerida: 0 } : {}),
    },
  });

  /** @type {Rol[]} */
  const roles = esSupermercado
    ? ['administrador_zenda', 'dueno', 'administrador', 'supervisor', 'cajero']
    : ['administrador_zenda', 'dueno', 'administrador', 'cajero', 'mesero', 'cocina'];
  /** @type {Partial<Record<Rol, string>>} */
  const encabezados = {};
  /** @type {Partial<Record<Rol, string>>} */
  const usuarios = {};

  for (const rol of roles) {
    const usuario = await conNegocio(negocio.id, (tx) =>
      tx.usuario.create({
        data: {
          tenantId: negocio.id,
          nombre: `${rol} ${nit}`,
          email: `${rol}@${nit}.test`,
          // Las pruebas de este archivo no inician sesión con contraseña.
          passwordHash: 'sin-contrasena',
          rol,
        },
      }),
    );
    const token = firmarTokenAcceso({ usuarioId: usuario.id, tenantId: negocio.id, rol });
    encabezados[rol] = `Bearer ${token}`;
    usuarios[rol] = usuario.id;
  }

  const caja = esSupermercado
    ? await conNegocio(negocio.id, (tx) =>
        tx.caja.create({ data: { tenantId: negocio.id, nombre: 'Caja 1' } }),
      )
    : null;

  return {
    tenantId: negocio.id,
    encabezados: /** @type {Record<Rol, string>} */ (encabezados),
    usuarios: /** @type {Record<Rol, string>} */ (usuarios),
    cajaId: caja?.id ?? null,
  };
}

/**
 * Crea una cuenta de Zenda para la consola y firma su token de acceso (sin pasar por el
 * ingreso, para que las pruebas sean rápidas).
 * @param {string} email Único en la base de pruebas.
 * @param {{ contrasena?: string, activa?: boolean }} [opciones] Con contraseña, puede ingresar.
 * @returns {Promise<{ cuentaId: string, encabezado: string }>}
 */
export async function crearCuentaZendaDePrueba(email, { contrasena, activa = true } = {}) {
  const passwordHash = contrasena ? await hashearContrasena(contrasena) : 'sin-contrasena';
  const cuenta = await prisma.cuentaZenda.create({
    data: { nombre: `Zenda ${email}`, email, passwordHash, activa },
  });
  return {
    cuentaId: cuenta.id,
    encabezado: `Bearer ${firmarTokenConsola({ cuentaId: cuenta.id })}`,
  };
}
