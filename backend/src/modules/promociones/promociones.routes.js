// @ts-check
// Rutas de las promociones. Se montan en /promociones y van con el módulo de promociones del
// plan (planes Pro, Super y Super Pro).
// - La gerencia las crea, cambia y borra; el supervisor (SuperZenda) también las ve.
// - Las de hoy (GET /promociones/hoy): la caja rápida de SuperZenda (también el cajero) las trae
//   para mostrar el total con ellas; en un restaurante, el menú para tomar pedidos (también el
//   mesero) las muestra en cada plato, con su hora feliz. Allá el total lo calcula el API.
import { Router } from 'express';
import { esquemaParamsId } from '../../lib/esquemas.js';
import { autenticar, permitirRoles } from '../../middlewares/auth.js';
import { exigirModulo } from '../../middlewares/modulos.js';
import { validar } from '../../middlewares/validar.js';
import * as controlador from './promociones.controller.js';
import { esquemaPromocion } from './promociones.schemas.js';

const GERENCIA = /** @type {const} */ (['administrador_zenda', 'dueno', 'administrador']);
const SUPERVISAN = /** @type {const} */ ([...GERENCIA, 'supervisor']);
const EN_LA_CAJA = /** @type {const} */ ([...SUPERVISAN, 'cajero']);
/** Quienes venden: la caja y, en un restaurante, el mesero que toma el pedido. */
const VENDEN = /** @type {const} */ ([...EN_LA_CAJA, 'mesero']);

export const rutasPromociones = Router();
rutasPromociones.use(autenticar, exigirModulo('promociones'));

rutasPromociones.get('/', permitirRoles(...SUPERVISAN), controlador.listar);
rutasPromociones.get('/hoy', permitirRoles(...VENDEN), controlador.deHoy);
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
