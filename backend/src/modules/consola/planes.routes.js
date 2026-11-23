// @ts-check
// Planes en la consola de Zenda. Se monta en /plataforma/planes (ver src/rutas.js).
// - Ver todos, también los archivados, con cuántos negocios tiene cada uno.
// - Crear un plan y editarlo (o archivarlo); los negocios que lo tienen reciben el cambio en
//   vivo.
import { Router } from 'express';
import {
  autenticarConsola,
  obtenerCuentaZenda,
  soloConConsola,
} from '../../middlewares/consola.js';
import { validar } from '../../middlewares/validar.js';
import { avisarCambioDePlan } from '../negocios/negocios.eventos.js';
import { esquemaClaveDelPlan, esquemaCrearPlan, esquemaEditarPlan } from './planes.schemas.js';
import * as servicio from './planes.service.js';

export const rutasPlanesConsola = Router();
rutasPlanesConsola.use(soloConConsola, autenticarConsola);

// GET /plataforma/planes → { planes, modulos }
rutasPlanesConsola.get('/', async (_req, res) => {
  res.json(await servicio.listarPlanes());
});

// POST /plataforma/planes → 201 con el plan nuevo.
rutasPlanesConsola.post('/', validar({ body: esquemaCrearPlan }), async (_req, res) => {
  const { cuentaId } = obtenerCuentaZenda(res);
  res.status(201).json(await servicio.crearPlan(cuentaId, res.locals.entrada.body));
});

// PATCH /plataforma/planes/:clave → el plan como quedó.
rutasPlanesConsola.patch(
  '/:clave',
  validar({ params: esquemaClaveDelPlan, body: esquemaEditarPlan }),
  async (_req, res) => {
    const { clave } = res.locals.entrada.params;
    const { plan, cambiaParaLosNegocios } = await servicio.editarPlan(
      obtenerCuentaZenda(res).cuentaId,
      clave,
      res.locals.entrada.body,
    );
    // Ya se guardó: cada negocio con este plan recibe su plan como quedó (con sus ajustes).
    if (cambiaParaLosNegocios) {
      for (const negocio of await servicio.negociosConElPlan(clave)) {
        avisarCambioDePlan(negocio.id, negocio);
      }
    }
    res.json(plan);
  },
);
