// @ts-check
// Guardar en el equipo un archivo que llegó del API (por ejemplo, el Excel del catálogo).
import { diaEnColombia } from './fechas.js';

/**
 * Nombre del Excel del catálogo con la fecha de hoy en Colombia: "productos-2026-11-24.xlsx".
 * @param {Date} [fecha]
 */
export function nombreDelExcel(fecha = new Date()) {
  return `productos-${diaEnColombia(fecha)}.xlsx`;
}

/**
 * Hace que el navegador descargue un archivo con ese nombre.
 * @param {Blob} archivo
 * @param {string} nombre Por ejemplo "productos-2026-11-24.xlsx".
 */
export function guardarArchivo(archivo, nombre) {
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(archivo);
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  // Se libera después del clic: el navegador ya empezó la descarga.
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
}
