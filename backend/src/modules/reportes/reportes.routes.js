// @ts-check
// Rutas de los reportes de ventas. Solo las ven el administrador de Zenda, el dueño y el
// administrador, y solo si el plan del negocio trae el tablero del dueño. El margen es de
// SuperZenda (sale del costo de las compras). Lo descontado con las promociones va con el módulo
// de promociones (planes Pro, Super y Super Pro). El informe en Excel necesita el módulo
// reportes_excel (planes Pro, Super y Super Pro) y cada tipo de negocio tiene su libro: el de
// un restaurante trae meseros, propinas y domicilios; el de un supermercado, margen y
// devoluciones.
//
// Módulo pequeño: los controladores son de una línea y van junto a las rutas.
import { Router } from 'express';
import { autenticar, obtenerSesion, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import { prisma } from '../../lib/db.js';
import { TIPO_EXCEL } from '../menu/excelDeProductos.js';
import { tipoDelNegocio } from '../negocios/nichoDelNegocio.js';
import { obtenerDatosDelInforme } from './excel/datosDelInforme.js';
import { obtenerDatosDelRestaurante } from './excel/datosDelRestaurante.js';
import { crearInformeDelRestaurante } from './excel/informeDelRestaurante.js';
import { crearInformeExcel, nombreDelInforme } from './excel/informeExcel.js';
import { obtenerMargen } from './margen.service.js';
import { obtenerPromocionesDelPeriodo } from './promocionesDelPeriodo.service.js';
import { esquemaRangoReporte } from './reportes.schemas.js';
import * as servicio from './reportes.service.js';

export const rutasReportes = Router();
rutasReportes.use(
  autenticar,
  permitirRoles('administrador_zenda', 'dueno', 'administrador'),
  exigirModulo('reportes'),
);

/** Todos los reportes reciben el mismo rango de fechas: ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD */
const validarRango = validar({ query: esquemaRangoReporte });

// GET /reportes/resumen
rutasReportes.get('/resumen', validarRango, async (_req, res) => {
  res.json(await servicio.obtenerResumen(obtenerSesion(res), res.locals.entrada.query));
});

// GET /reportes/por-producto
rutasReportes.get('/por-producto', validarRango, async (_req, res) => {
  res.json(await servicio.obtenerVentasPorProducto(obtenerSesion(res), res.locals.entrada.query));
});

// GET /reportes/por-metodo-pago
rutasReportes.get('/por-metodo-pago', validarRango, async (_req, res) => {
  res.json(await servicio.obtenerVentasPorMetodoPago(obtenerSesion(res), res.locals.entrada.query));
});

// GET /reportes/por-opcion
rutasReportes.get('/por-opcion', validarRango, async (_req, res) => {
  res.json(await servicio.obtenerVentasPorOpcion(obtenerSesion(res), res.locals.entrada.query));
});

// GET /reportes/margen
rutasReportes.get('/margen', exigirNicho('supermercado'), validarRango, async (_req, res) => {
  res.json(await obtenerMargen(obtenerSesion(res), res.locals.entrada.query));
});

// GET /reportes/promociones: cuánto se descontó con cada promoción y en cuántas cuentas.
rutasReportes.get('/promociones', exigirModulo('promociones'), validarRango, async (_req, res) => {
  res.json(await obtenerPromocionesDelPeriodo(obtenerSesion(res), res.locals.entrada.query));
});

// GET /reportes/excel: el informe del periodo en un libro de Excel (el de su tipo de negocio).
rutasReportes.get('/excel', exigirModulo('reportes_excel'), validarRango, async (_req, res) => {
  const sesion = obtenerSesion(res);
  const rango = res.locals.entrada.query;
  // La tabla de negocios no tiene RLS: el tipo se lee sin abrir una transacción del negocio.
  const archivo =
    (await tipoDelNegocio(prisma, sesion.tenantId)) === 'supermercado'
      ? await crearInformeExcel(await obtenerDatosDelInforme(sesion, rango))
      : await crearInformeDelRestaurante(await obtenerDatosDelRestaurante(sesion, rango));
  res.type(TIPO_EXCEL).attachment(nombreDelInforme(rango)).send(archivo);
});
