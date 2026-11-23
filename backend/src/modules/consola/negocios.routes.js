// @ts-check
// Negocios en la consola de Zenda. Se monta en /plataforma/negocios (ver src/rutas.js).
// - Ver todos y la ficha de uno.
// - Crear un negocio con su dueño.
// - Registrar un pago y armar su plan personalizado; el negocio lo recibe en vivo.
import { Router } from 'express';
import {
  autenticarConsola,
  obtenerCuentaZenda,
  soloConConsola,
} from '../../middlewares/consola.js';
import { validar } from '../../middlewares/validar.js';
import { avisarCambioDePlan } from '../negocios/negocios.eventos.js';
import { esquemaAjusteSuscripcion, esquemaPagoSuscripcion } from '../negocios/negocios.schemas.js';
import {
  esquemaCrearNegocio,
  esquemaFiltrosNegocios,
  esquemaIdNegocio,
} from './negocios.schemas.js';
import * as servicio from './negocios.service.js';

export const rutasNegociosConsola = Router();
rutasNegociosConsola.use(soloConConsola, autenticarConsola);

// GET /plataforma/negocios?buscar=&estado= → { negocios }
rutasNegociosConsola.get('/', validar({ query: esquemaFiltrosNegocios }), async (_req, res) => {
  res.json(await servicio.listarNegocios(res.locals.entrada.query));
});

// POST /plataforma/negocios → 201 con la ficha del negocio nuevo.
rutasNegociosConsola.post('/', validar({ body: esquemaCrearNegocio }), async (_req, res) => {
  const { cuentaId } = obtenerCuentaZenda(res);
  res.status(201).json(await servicio.crearNegocio(cuentaId, res.locals.entrada.body));
});

// GET /plataforma/negocios/:id → la ficha.
rutasNegociosConsola.get('/:id', validar({ params: esquemaIdNegocio }), async (_req, res) => {
  res.json(await servicio.fichaDelNegocio(res.locals.entrada.params.id));
});

// POST /plataforma/negocios/:id/pagos → la ficha con el pago registrado.
rutasNegociosConsola.post(
  '/:id/pagos',
  validar({ params: esquemaIdNegocio, body: esquemaPagoSuscripcion }),
  async (_req, res) => {
    const { id } = res.locals.entrada.params;
    const negocio = await servicio.registrarPagoDelNegocio(
      obtenerCuentaZenda(res).cuentaId,
      id,
      res.locals.entrada.body,
    );
    avisarCambioDePlan(id, negocio);
    res.json(await servicio.fichaDelNegocio(id));
  },
);

// PATCH /plataforma/negocios/:id/suscripcion → la ficha con el plan como quedó.
rutasNegociosConsola.patch(
  '/:id/suscripcion',
  validar({ params: esquemaIdNegocio, body: esquemaAjusteSuscripcion }),
  async (_req, res) => {
    const { id } = res.locals.entrada.params;
    const negocio = await servicio.ajustarPlanDelNegocio(
      obtenerCuentaZenda(res).cuentaId,
      id,
      res.locals.entrada.body,
    );
    avisarCambioDePlan(id, negocio);
    res.json(await servicio.fichaDelNegocio(id));
  },
);
