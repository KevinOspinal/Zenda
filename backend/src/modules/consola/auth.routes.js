// @ts-check
// Ingreso a la consola de Zenda. Se monta en /plataforma/auth (ver src/rutas.js). Con la
// consola apagada (CONSOLA_HABILITADA), todas responden 404.
import { Router } from 'express';
import { z } from 'zod';
import {
  autenticarConsola,
  obtenerCuentaZenda,
  soloConConsola,
} from '../../middlewares/consola.js';
import { limiteLoginConsola, limiteRefreshConsola } from '../../middlewares/limitePeticiones.js';
import { validar } from '../../middlewares/validar.js';
import { esquemaRefreshToken } from '../auth/auth.schemas.js';
import {
  cerrarSesionConsola,
  iniciarSesionConsola,
  obtenerCuentaConsola,
  renovarSesionConsola,
} from './auth.service.js';

/** POST /plataforma/auth/login: sin NIT, las cuentas de Zenda no son de un negocio. */
export const esquemaLoginConsola = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('correo inválido')),
  password: z.string().min(1, 'es obligatoria').max(200),
});

export const rutasAuthConsola = Router();
rutasAuthConsola.use(soloConConsola);

// POST /plataforma/auth/login → 200 con los tokens y la cuenta.
rutasAuthConsola.post(
  '/login',
  limiteLoginConsola,
  validar({ body: esquemaLoginConsola }),
  async (_req, res) => {
    res.json(await iniciarSesionConsola(res.locals.entrada.body));
  },
);

// POST /plataforma/auth/refresh → 200 con tokens nuevos.
rutasAuthConsola.post(
  '/refresh',
  limiteRefreshConsola,
  validar({ body: esquemaRefreshToken }),
  async (_req, res) => {
    res.json(await renovarSesionConsola(res.locals.entrada.body.refreshToken));
  },
);

// POST /plataforma/auth/logout → 204.
rutasAuthConsola.post('/logout', validar({ body: esquemaRefreshToken }), async (_req, res) => {
  await cerrarSesionConsola(res.locals.entrada.body.refreshToken);
  res.status(204).end();
});

// GET /plataforma/auth/yo → la cuenta autenticada.
rutasAuthConsola.get('/yo', autenticarConsola, async (_req, res) => {
  res.json(await obtenerCuentaConsola(obtenerCuentaZenda(res).cuentaId));
});
