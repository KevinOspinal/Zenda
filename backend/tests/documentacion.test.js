// @ts-check
// Pruebas de la documentación Swagger: que se sirva, que cada ruta del API esté
// documentada (y que no haya documentación de rutas que ya no existen), que cada endpoint
// tenga la información mínima para entenderlo y que diga exactamente quién puede usarlo y qué
// módulo del plan necesita.
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ROLES } from '../src/config/roles.js';
import { documentoOpenApi } from '../src/docs/openapi.js';
import { autenticar } from '../src/middlewares/auth.js';
import { MODULOS } from '../src/rutas.js';

const app = createApp();
const METODOS_HTTP = ['get', 'post', 'put', 'patch', 'delete'];

/**
 * Claves de una ruta de Express en formato OpenAPI, una por método: "post /pedidos/{id}/cobrar".
 * @param {string} prefijo
 * @param {any} capa Capa del router que tiene una ruta.
 * @returns {string[]}
 */
function clavesDeLaRuta(prefijo, capa) {
  // "/:id/items/:itemId" → "/{id}/items/{itemId}"; la raíz "/" no agrega nada.
  const ruta = capa.route.path === '/' ? '' : capa.route.path.replace(/:(\w+)/g, '{$1}');
  return Object.keys(capa.route.methods).map((metodo) => `${metodo} ${prefijo}${ruta}`);
}

/**
 * Rutas reales registradas en Express, en formato OpenAPI: "post /pedidos/{id}/cobrar".
 * @returns {string[]}
 */
function rutasDeExpress() {
  const rutas = ['get /health'];
  for (const [prefijo, router] of MODULOS) {
    for (const capa of router.stack) {
      if (capa.route) rutas.push(...clavesDeLaRuta(prefijo, capa));
    }
  }
  return rutas.sort();
}

/**
 * Roles que deja pasar cada ruta real según su permitirRoles, con la clave de
 * rutasDeExpress: "post /usuarios" → ['administrador_zenda']. Un permitirRoles del router
 * (router.use) aplica a todas sus rutas. Las rutas sin permitirRoles no aparecen: las abre a
 * todos los roles o revisan el rol dentro del servicio.
 * @returns {Map<string, string[]>}
 */
function rolesDeExpress() {
  const roles = new Map();
  for (const [prefijo, router] of MODULOS) {
    /** @type {string[] | undefined} */
    let delRouter;
    for (const capa of /** @type {any[]} */ (router.stack)) {
      if (!capa.route) {
        delRouter = capa.handle.rolesPermitidos ?? delRouter;
        continue;
      }
      const deLaRuta = capa.route.stack.map((/** @type {any} */ c) => c.handle.rolesPermitidos);
      const listas = [delRouter, ...deLaRuta].filter(Boolean);
      if (listas.length === 0) continue;
      // Si hay varias listas, pasa quien esté en todas.
      const permitidos = ROLES.filter((rol) => listas.every((lista) => lista.includes(rol)));
      for (const clave of clavesDeLaRuta(prefijo, capa)) roles.set(clave, permitidos);
    }
  }
  return roles;
}

/**
 * Módulo del plan que exige cada ruta real según su exigirModulo, con la clave de
 * rutasDeExpress: "get /inventario" → 'inventario'. Un exigirModulo del router (router.use)
 * aplica a todas sus rutas. Las rutas que no exigen módulo no aparecen.
 * @returns {Map<string, string>}
 */
function modulosDeExpress() {
  const modulos = new Map();
  for (const [prefijo, router] of MODULOS) {
    /** @type {string | undefined} */
    let delRouter;
    for (const capa of /** @type {any[]} */ (router.stack)) {
      if (!capa.route) {
        delRouter = capa.handle.moduloRequerido ?? delRouter;
        continue;
      }
      const deLaRuta = capa.route.stack
        .map((/** @type {any} */ c) => c.handle.moduloRequerido)
        .find(Boolean);
      const modulo = deLaRuta ?? delRouter;
      if (!modulo) continue;
      for (const clave of clavesDeLaRuta(prefijo, capa)) modulos.set(clave, modulo);
    }
  }
  return modulos;
}

/**
 * Tipo de negocio que exige cada ruta real según su exigirNicho, con la clave de
 * rutasDeExpress: "get /mesas" → 'restaurante'. Un exigirNicho del router (router.use) aplica a
 * todas sus rutas. Las rutas de los dos tipos no aparecen.
 * @returns {Map<string, string>}
 */
function nichosDeExpress() {
  const nichos = new Map();
  for (const [prefijo, router] of MODULOS) {
    /** @type {string | undefined} */
    let delRouter;
    for (const capa of /** @type {any[]} */ (router.stack)) {
      if (!capa.route) {
        delRouter = capa.handle.nichoRequerido ?? delRouter;
        continue;
      }
      const deLaRuta = capa.route.stack
        .map((/** @type {any} */ c) => c.handle.nichoRequerido)
        .find(Boolean);
      const nicho = deLaRuta ?? delRouter;
      if (!nicho) continue;
      for (const clave of clavesDeLaRuta(prefijo, capa)) nichos.set(clave, nicho);
    }
  }
  return nichos;
}

/**
 * Qué sesión pide cada ruta real: 'consola' (autenticarConsola), 'negocio' (autenticar) o
 * 'ninguna' (pública). Un middleware del router (router.use) aplica a todas sus rutas.
 * @returns {Map<string, 'consola' | 'negocio' | 'ninguna'>}
 */
function sesionesDeExpress() {
  const sesiones = new Map();
  for (const [prefijo, router] of MODULOS) {
    /** @type {any[]} */
    const delRouter = [];
    for (const capa of /** @type {any[]} */ (router.stack)) {
      if (!capa.route) {
        delRouter.push(capa.handle);
        continue;
      }
      const manejadores = [
        ...delRouter,
        ...capa.route.stack.map((/** @type {any} */ c) => c.handle),
      ];
      const sesion = manejadores.some((m) => m.sesionDeConsola)
        ? 'consola'
        : manejadores.includes(autenticar)
          ? 'negocio'
          : 'ninguna';
      for (const clave of clavesDeLaRuta(prefijo, capa)) sesiones.set(clave, sesion);
    }
  }
  return sesiones;
}

/** @param {string[]} roles */
const enOrden = (roles) => [...roles].sort().join(', ');

/** Operaciones documentadas: [clave, operación]. */
function operacionesDocumentadas() {
  return Object.entries(documentoOpenApi.paths).flatMap(([ruta, metodos]) =>
    Object.entries(metodos)
      .filter(([metodo]) => METODOS_HTTP.includes(metodo))
      .map(([metodo, operacion]) => [`${metodo} ${ruta}`, operacion]),
  );
}

describe('documentación Swagger', () => {
  it('sirve la interfaz en /docs y el documento en /docs/openapi.json', async () => {
    const interfaz = await request(app).get('/docs/');
    const documento = await request(app).get('/docs/openapi.json');

    expect(interfaz.status).toBe(200);
    expect(interfaz.text).toContain('swagger-ui');
    expect(documento.status).toBe(200);
    expect(documento.body.openapi).toBe('3.1.0');
  });

  it('documenta exactamente las rutas que existen: ni una de más ni una de menos', () => {
    const documentadas = operacionesDocumentadas()
      .map(([clave]) => clave)
      .sort();

    expect(documentadas).toEqual(rutasDeExpress());
  });

  it('cada endpoint tiene grupo, resumen, descripción con roles y una respuesta exitosa', () => {
    for (const [clave, operacion] of operacionesDocumentadas()) {
      const codigos = Object.keys(operacion.responses);

      expect(operacion.tags, clave).toHaveLength(1);
      expect(operacion.summary, clave).toBeTruthy();
      expect(operacion.description, clave).toMatch(/Público|Quién puede usarlo/);
      expect(
        codigos.some((codigo) => codigo.startsWith('2')),
        `${clave} sin respuesta exitosa`,
      ).toBe(true);
    }
  });

  it('los endpoints protegidos documentan el 401 y los públicos no piden token', () => {
    for (const [clave, operacion] of operacionesDocumentadas()) {
      const publica = Array.isArray(operacion.security) && operacion.security.length === 0;
      if (publica) {
        expect(operacion.description, clave).toContain('Público');
      } else {
        expect(operacion.responses, clave).toHaveProperty('401');
      }
    }
  });

  it('cada grupo usado está declarado y cada referencia a un error existe', () => {
    const grupos = new Set(documentoOpenApi.tags.map((tag) => tag.name));
    const errores = new Set(Object.keys(documentoOpenApi.components.responses));

    for (const [clave, operacion] of operacionesDocumentadas()) {
      expect(grupos.has(operacion.tags[0]), `${clave}: grupo ${operacion.tags[0]}`).toBe(true);
      for (const respuesta of Object.values(operacion.responses)) {
        if (respuesta.$ref) {
          expect(errores.has(respuesta.$ref.split('/').pop()), `${clave}: ${respuesta.$ref}`).toBe(
            true,
          );
        }
      }
    }
  });

  it('cada ruta documenta exactamente los roles que la pueden usar', () => {
    // La lectura de los permisos funciona: un caso conocido.
    expect(rolesDeExpress().get('post /usuarios')).toEqual(['administrador_zenda']);
    expect(rolesDeExpress().get('get /reportes/resumen')).toEqual([
      'administrador_zenda',
      'dueno',
      'administrador',
    ]);

    const documentadas = new Map(operacionesDocumentadas());
    const diferencias = [...rolesDeExpress()]
      .filter(([clave, roles]) => {
        const documentados = documentadas.get(clave)?.['x-roles'];
        return !documentados || enOrden(documentados) !== enOrden(roles);
      })
      .map(
        ([clave, roles]) =>
          `${clave}: la ruta deja pasar a ${enOrden(roles)}; Swagger dice ` +
          `${enOrden(documentadas.get(clave)?.['x-roles'] ?? [])}`,
      );

    expect(diferencias).toEqual([]);
  });

  it('cada ruta documenta exactamente el módulo del plan que necesita', () => {
    // La lectura de los módulos funciona: uno de todo el router, uno de una sola ruta y una
    // ruta del mismo router que no lo exige.
    expect(modulosDeExpress().get('get /inventario')).toBe('inventario');
    expect(modulosDeExpress().get('post /domiciliarios')).toBe('domicilios');
    expect(modulosDeExpress().has('get /domiciliarios')).toBe(false);

    const enSwagger = operacionesDocumentadas()
      .filter(([, operacion]) => operacion['x-modulo'])
      .map(([clave, operacion]) => [clave, operacion['x-modulo']]);

    expect(Object.fromEntries(enSwagger)).toEqual(Object.fromEntries(modulosDeExpress()));
  });

  it('cada ruta documenta exactamente el tipo de negocio que necesita', () => {
    // La lectura funciona: uno de todo el router, uno de una sola ruta y una ruta del mismo
    // router que es de los dos tipos.
    expect(nichosDeExpress().get('get /mesas')).toBe('restaurante');
    expect(nichosDeExpress().get('post /pedidos/{id}/enviar-cocina')).toBe('restaurante');
    expect(nichosDeExpress().has('post /pedidos/{id}/cobrar')).toBe(false);

    const enSwagger = operacionesDocumentadas()
      .filter(([, operacion]) => operacion['x-nicho'])
      .map(([clave, operacion]) => [clave, operacion['x-nicho']]);

    expect(Object.fromEntries(enSwagger)).toEqual(Object.fromEntries(nichosDeExpress()));
  });

  it('la consola de Zenda usa solo su sesión, y las rutas de los negocios nunca la usan', () => {
    const sesiones = sesionesDeExpress();
    // La lectura funciona: un caso de cada tipo.
    expect(sesiones.get('get /plataforma/auth/yo')).toBe('consola');
    expect(sesiones.get('post /plataforma/auth/login')).toBe('ninguna');
    expect(sesiones.get('get /auth/yo')).toBe('negocio');

    const documentadas = new Map(operacionesDocumentadas());
    const problemas = [...sesiones].flatMap(([clave, sesion]) => {
      const deLaConsola = clave.split(' ')[1].startsWith('/plataforma/');
      const operacion = documentadas.get(clave);
      const publicaEnSwagger = Array.isArray(operacion?.security) && !operacion.security.length;
      if (deLaConsola && sesion === 'negocio') return [`${clave}: usa la sesión de un negocio`];
      if (!deLaConsola && sesion === 'consola') return [`${clave}: usa la sesión de la consola`];
      if (deLaConsola && operacion?.['x-consola'] !== true)
        return [`${clave}: Swagger no la marca`];
      if (deLaConsola && (sesion === 'ninguna') !== publicaEnSwagger) {
        return [`${clave}: Swagger y la ruta no coinciden en si es pública`];
      }
      if (!deLaConsola && operacion?.['x-consola'])
        return [`${clave}: Swagger la marca de consola`];
      return [];
    });

    expect(problemas).toEqual([]);
  });

  it('el administrador de Zenda puede todo lo que puede el dueño', () => {
    const enLasRutas = [...rolesDeExpress()];
    const enSwagger = operacionesDocumentadas().map(([clave, operacion]) => [
      clave,
      operacion['x-roles'] ?? [],
    ]);
    const sinElAdministradorDeZenda = [...enLasRutas, ...enSwagger]
      .filter(([, roles]) => roles.includes('dueno') && !roles.includes('administrador_zenda'))
      .map(([clave]) => clave);

    expect(sinElAdministradorDeZenda).toEqual([]);
  });
});
