// @ts-check
// Funciones de apoyo para las pruebas: crean negocios con usuarios y entregan sus tokens.
import { prisma } from '../src/lib/db.js';
import { conNegocio } from '../src/lib/negocio.js';
import { firmarTokenAcceso } from '../src/lib/tokens.js';

/** @typedef {'administrador_zenda' | 'dueno' | 'administrador' | 'cajero' | 'mesero' | 'cocina'} Rol */

/**
 * @typedef {object} NegocioDePrueba
 * @property {string} tenantId
 * @property {Record<Rol, string>} encabezados Encabezado `Authorization` listo para cada rol.
 * @property {Record<Rol, string>} usuarios Id del usuario de cada rol.
 */

/**
 * Crea un negocio con un usuario de cada rol y firma un token de acceso para cada uno.
 * Los tokens se firman directamente (sin pasar por el login) para que las pruebas sean rápidas.
 *
 * El negocio queda en el plan Pro, que trae todos los módulos y no tiene límite de usuarios: así
 * cada prueba prueba su función y no el plan. Las pruebas de los planes piden el suyo.
 *
 * @param {string} nit NIT único para la prueba (los archivos de prueba comparten la base).
 * @param {{ regimenImpuesto?: 'responsable_inc' | 'franquicia_iva' | 'no_responsable',
 *   plan?: 'esencial' | 'restaurante' | 'pro' }} [opciones]
 * @returns {Promise<NegocioDePrueba>}
 */
export async function crearNegocioDePrueba(nit, { regimenImpuesto, plan = 'pro' } = {}) {
  const negocio = await prisma.tenant.create({
    data: { nombre: `Negocio ${nit}`, nit, regimenImpuesto, plan },
  });

  /** @type {Rol[]} */
  const roles = ['administrador_zenda', 'dueno', 'administrador', 'cajero', 'mesero', 'cocina'];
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

  return {
    tenantId: negocio.id,
    encabezados: /** @type {Record<Rol, string>} */ (encabezados),
    usuarios: /** @type {Record<Rol, string>} */ (usuarios),
  };
}
