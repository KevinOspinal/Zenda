// @ts-check
// Rutas de los pedidos.
// - Tomar pedidos, agregar o quitar ítems, enviar a cocina y dividir: todos menos la cocina.
// - Ver los pedidos y avanzar los platos: todos. Cada paso tiene su regla en el servicio: la
//   cocina marca "preparando" y "listo"; el mesero, "entregado".
// - Cobrar: cajero, administrador, dueño y administrador de Zenda (el mesero no cobra).
// - Domicilios (corregir sus datos y despacharlos) y entregar pedidos (sin mesa, o de mesa
//   cobrados que no van a cocina): cajero, administrador, dueño y administrador de Zenda.
//   Registrar un domicilio también (lo revisa el servicio). El domiciliario consulta y entrega
//   solo los domicilios que lleva él (lo revisa el servicio).
// - Anular: supervisor, administrador, dueño y administrador de Zenda. En un supermercado también
//   el cajero, con el PIN de quien autoriza (lo revisa el servicio).
// La cocina (enviar y avanzar los platos) y dividir la cuenta son de los restaurantes: en un
// supermercado lo vendido sale con el cliente al cobrar.
import { Router } from 'express';
import { esquemaParamsId } from '../../lib/esquemas.js';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './pedidos.controller.js';
import {
  esquemaActualizarDomicilio,
  esquemaAnular,
  esquemaCobrar,
  esquemaCrearPedido,
  esquemaDespachar,
  esquemaDividir,
  esquemaEstadoCocina,
  esquemaEstadoCocinaPedido,
  esquemaFiltrosPedidos,
  esquemaItem,
  esquemaParamsItem,
} from './pedidos.schemas.js';

const atienden = permitirRoles(
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
  'mesero',
);
const cobran = permitirRoles(
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
);
// El supervisor (SuperZenda) también anula: es quien autoriza lo delicado en las cajas. El cajero
// de un supermercado anula con su autorización (el PIN); en un restaurante, no (lo revisa el
// servicio).
const anulan = permitirRoles(
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
);
const soloRestaurantes = exigirNicho('restaurante');
const entregan = permitirRoles(
  'administrador_zenda',
  'dueno',
  'administrador',
  'supervisor',
  'cajero',
  'domiciliario',
);

export const rutasPedidos = Router();
rutasPedidos.use(autenticar);

rutasPedidos.post('/', atienden, validar({ body: esquemaCrearPedido }), controlador.crear);
rutasPedidos.get('/', validar({ query: esquemaFiltrosPedidos }), controlador.listar);
rutasPedidos.get('/:id', validar({ params: esquemaParamsId }), controlador.obtener);

rutasPedidos.post(
  '/:id/items',
  atienden,
  validar({ params: esquemaParamsId, body: esquemaItem }),
  controlador.agregarItem,
);
rutasPedidos.delete(
  '/:id/items/:itemId',
  atienden,
  validar({ params: esquemaParamsItem }),
  controlador.quitarItem,
);
rutasPedidos.patch(
  '/:id/items/:itemId/cocina',
  soloRestaurantes,
  validar({ params: esquemaParamsItem, body: esquemaEstadoCocina }),
  controlador.cambiarEstadoCocina,
);
// Todos los platos a la vez; quién marca cada paso lo revisa el servicio.
rutasPedidos.patch(
  '/:id/cocina',
  soloRestaurantes,
  validar({ params: esquemaParamsId, body: esquemaEstadoCocinaPedido }),
  controlador.cambiarEstadoCocinaDelPedido,
);
rutasPedidos.post(
  '/:id/enviar-cocina',
  soloRestaurantes,
  atienden,
  validar({ params: esquemaParamsId }),
  controlador.enviarACocina,
);

// Dividir la cuenta: todos menos la cocina (no mueve dinero; normalmente lo hace el mesero).
rutasPedidos.post(
  '/:id/dividir',
  soloRestaurantes,
  atienden,
  validar({ params: esquemaParamsId, body: esquemaDividir }),
  controlador.dividir,
);
// La vista previa de dividir (con las promociones de cada cuenta): no cambia nada.
rutasPedidos.post(
  '/:id/dividir/simular',
  soloRestaurantes,
  atienden,
  validar({ params: esquemaParamsId, body: esquemaDividir }),
  controlador.simularDivision,
);

rutasPedidos.post(
  '/:id/cobrar',
  cobran,
  validar({ params: esquemaParamsId, body: esquemaCobrar }),
  controlador.cobrar,
);
rutasPedidos.post(
  '/:id/anular',
  anulan,
  validar({ params: esquemaParamsId, body: esquemaAnular }),
  controlador.anular,
);

rutasPedidos.patch(
  '/:id/domicilio',
  cobran,
  validar({ params: esquemaParamsId, body: esquemaActualizarDomicilio }),
  controlador.actualizarDomicilio,
);
rutasPedidos.post(
  '/:id/despachar',
  cobran,
  validar({ params: esquemaParamsId, body: esquemaDespachar }),
  controlador.despachar,
);
rutasPedidos.post(
  '/:id/entregar',
  entregan,
  validar({ params: esquemaParamsId }),
  controlador.entregar,
);
