// @ts-check
// Lista de módulos del API con el prefijo en el que se montan.
//
// Está en un solo lugar para que app.js los registre y para que la prueba de la
// documentación compruebe que ninguna ruta quedó sin documentar en Swagger.
import { rutasAuditoria } from './modules/auditoria/auditoria.routes.js';
import { rutasAuth } from './modules/auth/auth.routes.js';
import { rutasAutorizaciones } from './modules/autorizaciones/autorizaciones.routes.js';
import { rutasDevoluciones } from './modules/devoluciones/devoluciones.routes.js';
import { rutasCaja } from './modules/caja/caja.routes.js';
import { rutasCajas } from './modules/cajas/cajas.routes.js';
import { rutasClientes } from './modules/clientes/clientes.routes.js';
import { rutasCompras } from './modules/compras/compras.routes.js';
import { rutasPromociones } from './modules/promociones/promociones.routes.js';
import { rutasPuntos } from './modules/puntos/puntos.routes.js';
import { rutasAuthConsola } from './modules/consola/auth.routes.js';
import { rutasHistorialConsola } from './modules/consola/historial.routes.js';
import { rutasNegociosConsola } from './modules/consola/negocios.routes.js';
import { rutasPlanesConsola } from './modules/consola/planes.routes.js';
import { rutasDomiciliarios } from './modules/domiciliarios/domiciliarios.routes.js';
import { rutasInventario } from './modules/inventario/inventario.routes.js';
import { rutasCategorias, rutasMenu, rutasProductos } from './modules/menu/menu.routes.js';
import { rutasMesas } from './modules/mesas/mesas.routes.js';
import { rutasNegocios } from './modules/negocios/negocios.routes.js';
import { rutasGruposOpciones } from './modules/opciones/opciones.routes.js';
import { rutasPedidos } from './modules/pedidos/pedidos.routes.js';
import { rutasPlanes } from './modules/planes/planes.routes.js';
import { rutasProveedores } from './modules/proveedores/proveedores.routes.js';
import { rutasRecibos } from './modules/recibos/recibos.routes.js';
import { rutasReportes } from './modules/reportes/reportes.routes.js';
import { rutasUsuarios } from './modules/usuarios/usuarios.routes.js';
import { rutasVentas } from './modules/ventas/ventas.routes.js';

/** @type {ReadonlyArray<[prefijo: string, rutas: import('express').Router]>} */
export const MODULOS = Object.freeze([
  ['/negocios', rutasNegocios],
  ['/planes', rutasPlanes],
  ['/auth', rutasAuth],
  ['/usuarios', rutasUsuarios],
  ['/menu', rutasMenu],
  ['/categorias', rutasCategorias],
  ['/productos', rutasProductos],
  ['/grupos-opciones', rutasGruposOpciones],
  ['/mesas', rutasMesas],
  ['/clientes', rutasClientes],
  ['/caja', rutasCaja],
  ['/cajas', rutasCajas],
  ['/pedidos', rutasPedidos],
  ['/recibos', rutasRecibos],
  ['/ventas', rutasVentas],
  ['/autorizaciones', rutasAutorizaciones],
  ['/devoluciones', rutasDevoluciones],
  ['/domiciliarios', rutasDomiciliarios],
  ['/inventario', rutasInventario],
  ['/proveedores', rutasProveedores],
  ['/compras', rutasCompras],
  ['/puntos', rutasPuntos],
  ['/promociones', rutasPromociones],
  ['/reportes', rutasReportes],
  ['/auditoria', rutasAuditoria],
  // Consola de Zenda: su propia sesión (ver src/middlewares/consola.js).
  ['/plataforma/auth', rutasAuthConsola],
  ['/plataforma/negocios', rutasNegociosConsola],
  ['/plataforma/planes', rutasPlanesConsola],
  ['/plataforma/historial', rutasHistorialConsola],
]);
