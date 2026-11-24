// @ts-check
// Los proveedores del supermercado (SuperZenda), con lo que se le debe a cada uno. Los usan
// Compras (la lista de proveedores y registrar una compra) y las cuentas por pagar.
// Un proveedor no se borra: se desactiva (sus compras lo nombran).

/**
 * Un proveedor como lo manda GET /proveedores.
 * @typedef {object} Proveedor
 * @property {string} id
 * @property {string} nombre
 * @property {string | null} nit
 * @property {string | null} contacto
 * @property {string | null} telefono
 * @property {number} plazoDias Días de crédito: 0 = de contado.
 * @property {string | null} notas
 * @property {boolean} activo
 * @property {string} porPagar Lo que se le debe.
 * @property {number} comprasPorPagar
 * @property {string} vencido Lo que ya pasó de su fecha.
 * @property {string | null} proximoVencimiento AAAA-MM-DD
 */

/**
 * Lo que se escribe de un proveedor (POST y PATCH /proveedores).
 * @typedef {{ nombre?: string, nit?: string | null, contacto?: string | null,
 *   telefono?: string | null, plazoDias?: number, notas?: string | null,
 *   activo?: boolean }} DatosProveedor
 */

export const useProveedoresStore = defineStore('proveedores', () => {
  const lista = ref(/** @type {Proveedor[]} */ ([]));
  /** sin_cargar · cargando · listo · error */
  const estado = ref('sin_cargar');

  /** Los que se pueden elegir al registrar una compra. */
  const activos = computed(() => lista.value.filter((proveedor) => proveedor.activo));

  async function cargar() {
    if (estado.value !== 'listo') estado.value = 'cargando';
    try {
      lista.value = await useApi().get('/proveedores');
      estado.value = 'listo';
    } catch {
      if (estado.value !== 'listo') estado.value = 'error';
    }
  }

  /**
   * @param {DatosProveedor & { nombre: string }} datos
   * @returns {Promise<Proveedor>}
   */
  async function crear(datos) {
    const nuevo = await useApi().post('/proveedores', datos);
    await cargar();
    return nuevo;
  }

  /**
   * Cambia sus datos, o lo activa o desactiva.
   * @param {string} id
   * @param {DatosProveedor} datos
   */
  async function actualizar(id, datos) {
    const actualizado = await useApi().patch(`/proveedores/${id}`, datos);
    await cargar();
    return actualizado;
  }

  return { lista, estado, activos, cargar, crear, actualizar };
});
