// @ts-check
// Rutas de las promociones. Se montan en /promociones y van con el módulo de promociones del
// plan (planes Pro, Super y Super Pro).
// - La gerencia las crea, cambia y borra; el supervisor (SuperZenda) también las ve.
// - La caja rápida de SuperZenda (también el cajero) trae las de hoy para mostrar el total con
//   ellas. En un restaurante no hace falta: el API calcula el pedido con sus promociones.
import { Router } from 'express';
import { esquemaParamsId } from '../../lib/esquemas.js';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { exigirNicho } from '../../middlewares/nichos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './promociones.controller.js';
import { esquemaPromocion } from './promociones.schemas.js';

const GERENCIA = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);
const SUPERVISAN = /** @type {const} */ ([...GERENCIA, 'supervisor']);
const EN_LA_CAJA = /** @type {const} */ ([...SUPERVISAN, 'cajero']);

export const rutasPromociones = Router();
rutasPromociones.use(autenticar, exigirModulo('promociones'));

rutasPromociones.get('/', permitirRoles(...SUPERVISAN), controlador.listar);
rutasPromociones.get(
  '/hoy',
  exigirNicho('supermercado'),
  permitirRoles(...EN_LA_CAJA),
  controlador.deHoy,
);
rutasPromociones.post(
  '/',
  permitirRoles(...GERENCIA),
  validar({ body: esquemaPromocion }),
  controlador.crear,
);
rutasPromociones.put(
  '/:id',
  permitirRoles(...GERENCIA),
  validar({ params: esquemaParamsId, body: esquemaPromocion }),
  controlador.actualizar,
);
rutasPromociones.delete(
  '/:id',
  permitirRoles(...GERENCIA),
  validar({ params: esquemaParamsId }),
  controlador.eliminar,
);
