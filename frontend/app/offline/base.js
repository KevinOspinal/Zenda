// @ts-check
// La base de datos de este equipo (IndexedDB, con Dexie) para vender sin internet (fase S7):
// - productos: el catálogo de la caja con sus códigos y PLU, por negocio.
// - ventas: las ventas hechas sin internet que faltan por enviar, en el orden en que se hicieron.
// - datos: lo demás que la caja necesita sin internet (teclas rápidas, promociones de hoy, cuándo
//   se actualizó el catálogo).
// No guarda tokens ni datos personales de clientes.
import Dexie from 'dexie';

/** @type {Dexie | null} */
let base = null;

/** Si el navegador tiene dónde guardar (IndexedDB). */
export function hayBaseLocal() {
  return typeof indexedDB !== 'undefined';
}

/** La base del equipo (se abre la primera vez que se usa). */
export function baseLocal() {
  if (!base) {
    base = new Dexie('zenda-caja');
    base.version(1).stores({
      productos: 'id, tenantId, *codigos, [tenantId+plu]',
      ventas: 'uuidOffline, tenantId, creadaEn',
      datos: '[tenantId+clave]',
    });
  }
  return base;
}

/**
 * Copia simple de lo que se va a guardar: IndexedDB no acepta los objetos reactivos de Vue.
 * @template T
 * @param {T} valor
 * @returns {T}
 */
export function copiaParaGuardar(valor) {
  return JSON.parse(JSON.stringify(valor));
}
