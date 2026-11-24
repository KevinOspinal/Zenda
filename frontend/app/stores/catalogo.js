// @ts-check
// El catálogo de un supermercado (SuperZenda): miles de productos que no se traen todos de una
// vez. La búsqueda la hace el API por páginas (GET /productos/buscar), sin importar tildes ni
// mayúsculas, por nombre, marca, código de barras o PLU.
//
// Los filtros y la página se quedan al salir y volver a la pantalla. Si llegan dos respuestas
// en desorden (se escribió rápido), solo cuenta la de la última búsqueda.

/** @typedef {import('~/utils/productos.js').EstadoDelFiltro} EstadoDelFiltro */

export const useCatalogoStore = defineStore('catalogo', () => {
  const categorias = ref(/** @type {{ id: string, nombre: string, orden: number }[]} */ ([]));
  const productos = ref(/** @type {any[]} */ ([]));
  const total = ref(0);
  const paginas = ref(0);
  const pagina = ref(1);
  const filtros = reactive({
    texto: '',
    categoriaId: '',
    estado: /** @type {EstadoDelFiltro} */ ('todos'),
  });
  /** sin_cargar · cargando · listo · error */
  const estadoCarga = ref('sin_cargar');
  /** Hay una búsqueda en camino (la lista anterior sigue a la vista). */
  const buscando = ref(false);
  const errorCarga = ref('');

  /** Número de la última búsqueda: las respuestas de las anteriores se descartan. */
  let ultimaBusqueda = 0;

  /** Hay algún filtro puesto (para el mensaje de "sin resultados"). */
  const hayFiltros = computed(
    () => Boolean(filtros.texto.trim() || filtros.categoriaId) || filtros.estado !== 'todos',
  );

  /** Los parámetros de GET /productos/buscar según los filtros y la página. */
  function consulta() {
    /** @type {Record<string, string | number>} */
    const parametros = { pagina: pagina.value, porPagina: PRODUCTOS_POR_PAGINA };
    const texto = filtros.texto.trim();
    if (texto) parametros.texto = texto;
    if (filtros.categoriaId) parametros.categoriaId = filtros.categoriaId;
    if (filtros.estado === 'activos') parametros.activo = 'true';
    if (filtros.estado === 'inactivos') parametros.activo = 'false';
    if (filtros.estado === 'por_agotarse') parametros.porAgotarse = 'true';
    return parametros;
  }

  /** Trae la página actual con los filtros actuales. */
  async function buscar() {
    const numero = ++ultimaBusqueda;
    if (estadoCarga.value !== 'listo') estadoCarga.value = 'cargando';
    buscando.value = true;
    try {
      const resultado = await useApi().get('/productos/buscar', consulta());
      if (numero !== ultimaBusqueda) return;
      productos.value = resultado.productos;
      total.value = resultado.total;
      paginas.value = resultado.paginas;
      estadoCarga.value = 'listo';
      errorCarga.value = '';
    } catch (error) {
      if (numero !== ultimaBusqueda) return;
      errorCarga.value = error instanceof Error ? error.message : MENSAJE_ERROR_GENERICO;
      // Si ya había una lista, se queda a la vista con el aviso del error.
      if (estadoCarga.value !== 'listo') estadoCarga.value = 'error';
    } finally {
      if (numero === ultimaBusqueda) buscando.value = false;
    }
  }

  /** Trae las categorías (para el filtro y el formulario). */
  async function cargarCategorias() {
    categorias.value = await useApi().get('/categorias');
    // Si la categoría del filtro ya no existe, se quita.
    if (filtros.categoriaId && !categorias.value.some((c) => c.id === filtros.categoriaId)) {
      filtros.categoriaId = '';
    }
  }

  /** Trae las categorías y la página actual. */
  async function cargar() {
    try {
      await cargarCategorias();
    } catch (error) {
      errorCarga.value = error instanceof Error ? error.message : MENSAJE_ERROR_GENERICO;
      estadoCarga.value = 'error';
      return;
    }
    await buscar();
  }

  /**
   * Cambia los filtros y vuelve a la primera página.
   * @param {Partial<typeof filtros>} cambios
   */
  function filtrar(cambios) {
    Object.assign(filtros, cambios);
    pagina.value = 1;
    return buscar();
  }

  /** @param {number} numero */
  function irAPagina(numero) {
    pagina.value = numero;
    return buscar();
  }

  /**
   * Pone al día un producto de la lista (después de editarlo o de activarlo).
   * @param {any} producto
   */
  function actualizarEnLista(producto) {
    const indice = productos.value.findIndex((actual) => actual.id === producto.id);
    if (indice !== -1) productos.value[indice] = producto;
  }

  return {
    categorias,
    productos,
    total,
    paginas,
    pagina,
    filtros,
    estadoCarga,
    buscando,
    errorCarga,
    hayFiltros,
    buscar,
    cargar,
    cargarCategorias,
    filtrar,
    irAPagina,
    actualizarEnLista,
  };
});
