// @ts-check
// Rutas del catálogo de planes de Zenda. Todos los roles lo consultan: los precios son
// públicos (están en la página de ventas) y la app lo usa para decir en qué plan viene un
// módulo que el negocio no tiene.
import { Router } from 'express';
import { autenticar, obtenerSesion } from '../../middlewares/auth.js';
import { obtenerCatalogo } from './planes.service.js';

export const rutasPlanes = Router();

// GET /planes → { planes, modulos } del tipo del negocio
rutasPlanes.get('/', autenticar, async (_req, res) => {
  res.json(await obtenerCatalogo(obtenerSesion(res).tenantId));
});
