// @ts-check
// Pruebas de lo que ve el negocio de su plan de Zenda: el aviso de arriba (prueba, por vencer,
// vencida) y "Tu plan de Zenda" en la configuración.
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import FormularioAjusteSuscripcion from '~/components/admin/FormularioAjusteSuscripcion.vue';
import FormularioPagoSuscripcion from '~/components/admin/FormularioPagoSuscripcion.vue';
import SuscripcionDeZenda from '~/components/admin/SuscripcionDeZenda.vue';
import AvisoDelPlan from '~/components/comunes/AvisoDelPlan.vue';
import PaginaConfiguracion from '~/pages/admin/configuracion.vue';
import { useSesionStore } from '~/stores/sesion.js';
import { simularBackend } from './ayudantes.js';

const { fetchFalso, rutaFalsa } = vi.hoisted(() => ({
  fetchFalso: vi.fn(),
  // La ruta que ve el aviso. Se simula para no mover el router de verdad: su middleware y
  // la ruta quedarían cambiados para las pruebas siguientes.
  rutaFalsa: { path: '/reportes', meta: /** @type {Record<string, unknown>} */ ({}) },
}));
mockNuxtImport('$fetch', () => fetchFalso);
mockNuxtImport('useRoute', () => () => rutaFalsa);

/**
 * Suscripción como la entrega el API.
 * @param {Partial<import('~/utils/suscripcion.js').Suscripcion>} [cambios]
 * @returns {import('~/utils/suscripcion.js').Suscripcion}
 */
const suscripcion = (cambios = {}) => ({
  plan: 'restaurante',
  nombrePlan: 'Restaurante',
  enPrueba: true,
  cicloPago: null,
  precio: '120000',
  venceEl: '2026-12-19',
  graciaHasta: '2026-12-22',
  diasRestantes: 12,
  suspendidaAMano: false,
  estado: 'prueba',
  ajustes: { modulosAgregados: [], modulosQuitados: [], maxUsuarios: null, precioAcordado: null },
  ...cambios,
});

/** Catálogo como lo entrega GET /planes. */
const CATALOGO = {
  planes: [
    {
      clave: 'esencial',
      nombre: 'Esencial',
      descripcion: 'Cafeterías y negocios pequeños',
      precioMensual: '70000',
      precioAnual: '700000',
      maxUsuarios: 3,
      modulos: [],
    },
    {
      clave: 'restaurante',
      nombre: 'Restaurante',
      descripcion: 'Restaurantes con meseros, cocina y domicilios',
      precioMensual: '120000',
      precioAnual: '1200000',
      maxUsuarios: 10,
      modulos: ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes'],
    },
    {
      clave: 'pro',
      nombre: 'Pro',
      descripcion: 'Negocios con mucho movimiento y varios turnos',
      precioMensual: '200000',
      precioAnual: '2000000',
      maxUsuarios: null,
      modulos: ['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes', 'auditoria'],
    },
  ],
  modulos: [],
};

/**
 * Sesión de un rol en un negocio con esa suscripción.
 * @param {import('~/utils/roles.js').Rol} rol
 * @param {import('~/utils/suscripcion.js').Suscripcion} [conSuscripcion]
 */
function sesionComo(rol, conSuscripcion = suscripcion()) {
  const sesion = useSesionStore();
  sesion.usuario = { id: 'u1', nombre: 'Rosa Montoya', email: 'rosa@x.test', rol };
  sesion.negocio = {
    id: 'n1',
    nombre: 'La Industria',
    nit: '900111222',
    suscripcion: conSuscripcion,
  };
}

beforeEach(() => {
  fetchFalso.mockReset();
  rutaFalsa.path = '/reportes';
  rutaFalsa.meta = {};
  localStorage.clear();
  document.body.querySelectorAll('[role="dialog"]').forEach((dialogo) => dialogo.remove());
});

/**
 * Cuerpo que recibió el backend simulado en una ruta y método.
 * @param {string} metodo
 * @param {string} ruta
 */
const cuerpoEnviado = (metodo, ruta) =>
  fetchFalso.mock.calls.find(([r, o]) => r === ruta && (o?.method ?? 'GET') === metodo)?.[1]?.body;

/**
 * El diálogo abierto que contiene un texto (los modales van al final del body).
 * @param {string} texto
 */
const dialogoCon = (texto) =>
  vi.waitFor(() => {
    const dialogo = [...document.body.querySelectorAll('[role="dialog"]')].find((d) =>
      d.textContent?.includes(texto),
    );
    expect(dialogo).toBeTruthy();
    return /** @type {HTMLElement} */ (dialogo);
  });

/** Negocio como lo entrega GET /negocios/actual, con su suscripción. */
const negocioCon = (conSuscripcion = suscripcion()) => ({
  id: 'n1',
  nombre: 'La Industria',
  nit: '900111222',
  regimenImpuesto: 'responsable_inc',
  propinaSugerida: '10',
  valorDomicilio: '3000',
  suscripcion: conSuscripcion,
});

describe('aviso del plan', () => {
  it('el dueño en prueba ve cuántos días le quedan y un botón a WhatsApp de Zenda', async () => {
    sesionComo('dueno');
    const aviso = await mountSuspended(AvisoDelPlan);

    expect(aviso.text()).toContain('Te quedan 12 días de prueba');
    expect(aviso.find('h2').text()).toBe('Te quedan 12 días de prueba');
    const enlace = aviso.find('a[href^="https://wa.me/573137977250"]');
    expect(enlace.exists()).toBe(true);
    expect(enlace.text()).toContain('Elegir mi plan');
    expect(enlace.attributes('target')).toBe('_blank');
  });

  it('en la prueba muestra los días en grande y una barra con lo que queda', async () => {
    sesionComo('dueno', suscripcion({ diasRestantes: 15 }));
    const aviso = await mountSuspended(AvisoDelPlan);

    expect(aviso.text()).toContain('Prueba gratis');
    // La ficha grande y la barra son solo visuales: el título ya dice los días.
    const ficha = aviso.find('[aria-hidden="true"].size-16');
    expect(ficha.text()).toContain('15');
    expect(ficha.text()).toContain('días');
    const relleno = aviso.find('.max-w-sm > div');
    expect(relleno.attributes('style')).toContain('width: 50%');
  });

  it('no sale en Configuración, que ya muestra "Tu plan de Zenda"', async () => {
    sesionComo('dueno');
    rutaFalsa.path = '/admin/configuracion';
    rutaFalsa.meta = { seccion: 'configuracion', sinAvisoDelPlan: true };
    const aviso = await mountSuspended(AvisoDelPlan);

    expect(aviso.text()).toBe('');
  });

  it('los empleados no lo ven: el plan es asunto del dueño', async () => {
    sesionComo(
      'mesero',
      suscripcion({ plan: 'restaurante', diasRestantes: -1, estado: 'vencida' }),
    );
    const aviso = await mountSuspended(AvisoDelPlan);

    expect(aviso.text()).toBe('');
  });

  it('se oculta por hoy y no vuelve a salir hasta mañana', async () => {
    sesionComo('dueno');
    const aviso = await mountSuspended(AvisoDelPlan);

    await aviso.find('button[aria-label="Ocultar el aviso por hoy"]').trigger('click');

    await vi.waitFor(() => expect(aviso.text()).toBe(''));
    const otraVez = await mountSuspended(AvisoDelPlan);
    expect(otraVez.text()).toBe('');
  });

  it('vencida, en rojo, dice hasta cuándo puede pagar y no se puede ocultar', async () => {
    sesionComo(
      'dueno',
      suscripcion({
        enPrueba: false,
        cicloPago: 'mensual',
        venceEl: '2026-11-19',
        graciaHasta: '2026-11-22',
        diasRestantes: -1,
        estado: 'vencida',
      }),
    );
    const aviso = await mountSuspended(AvisoDelPlan);

    expect(aviso.text()).toContain('Tu plan venció el 19 de noviembre');
    expect(aviso.text()).toContain('Tienes hasta el 22 de noviembre para pagar');
    expect(aviso.find('button[aria-label="Ocultar el aviso por hoy"]').exists()).toBe(false);
    expect(aviso.find('a[href^="https://wa.me/"]').text()).toContain('Renovar por WhatsApp');
  });

  it('al administrador de Zenda lo lleva a la configuración, donde registra el pago', async () => {
    sesionComo('administrador_zenda', suscripcion({ diasRestantes: -10, estado: 'suspendida' }));
    const aviso = await mountSuspended(AvisoDelPlan);

    expect(aviso.text()).toContain('La cuenta de este negocio está suspendida');
    expect(aviso.find('a[href="/admin/configuracion"]').exists()).toBe(true);
    expect(aviso.find('a[href^="https://wa.me/"]').exists()).toBe(false);
  });
});

describe('tu plan en la configuración', () => {
  it('el dueño ve su plan, hasta cuándo está pagado y cómo renovarlo', async () => {
    sesionComo('dueno');
    const alDia = suscripcion({
      enPrueba: false,
      cicloPago: 'anual',
      precio: '1200000',
      venceEl: '2027-11-19',
      diasRestantes: 364,
      estado: 'al_dia',
    });
    simularBackend(fetchFalso, {
      'GET /negocios/actual': () => ({
        id: 'n1',
        nombre: 'La Industria',
        nit: '900111222',
        regimenImpuesto: 'responsable_inc',
        propinaSugerida: '10',
        valorDomicilio: '3000',
        suscripcion: alDia,
      }),
    });
    const pagina = await mountSuspended(PaginaConfiguracion);

    await vi.waitFor(() => expect(pagina.text()).toContain('Tu plan de Zenda'));
    const seccion = pagina.findAll('section').find((s) => s.text().includes('Tu plan de Zenda'));
    expect(seccion?.text()).toContain('Pagado hasta el 19 de noviembre de 2027');
    expect(seccion?.text()).toContain('Restaurante');
    expect(seccion?.text()).toContain('Anual');
    expect(seccion?.text()).toContain('$\u00a01.200.000 al año');
    expect(seccion?.text()).toContain('Al día');
    expect(seccion?.find('a[href^="https://wa.me/"]').text()).toContain(
      'Renovar o cambiar de plan',
    );
    // Lo que trae la configuración pone al día el aviso de arriba.
    expect(useSesionStore().negocio?.suscripcion).toEqual(alDia);
  });
});

describe('el administrador de Zenda maneja el plan', () => {
  it('solo el administrador de Zenda ve los botones para registrar pagos, corregir y suspender', async () => {
    simularBackend(fetchFalso, { 'GET /negocios/actual': () => negocioCon() });

    sesionComo('dueno');
    const delDueno = await mountSuspended(PaginaConfiguracion);
    await vi.waitFor(() => expect(delDueno.text()).toContain('Tu plan de Zenda'));
    expect(delDueno.text()).not.toContain('Registrar pago');
    expect(delDueno.text()).toContain('Elegir mi plan');

    sesionComo('administrador_zenda');
    const deZenda = await mountSuspended(PaginaConfiguracion);
    await vi.waitFor(() => expect(deZenda.text()).toContain('Registrar pago'));
    expect(deZenda.text()).toContain('Corregir plan o fecha');
    expect(deZenda.text()).toContain('Suspender');
    // A Zenda no le ofrece escribirse a sí mismo por WhatsApp.
    expect(deZenda.find('a[href^="https://wa.me/"]').exists()).toBe(false);
  });

  it('registra el pago con el plan, el ciclo y la nota', async () => {
    sesionComo('administrador_zenda');
    simularBackend(fetchFalso, {
      'GET /planes': () => CATALOGO,
      'POST /negocios/actual/suscripcion/pagos': () => negocioCon(),
    });
    const formulario = await mountSuspended(FormularioPagoSuscripcion, {
      props: { suscripcion: suscripcion() },
    });

    // En prueba, propone el plan que prueba, mensual, y dice desde cuándo se cuenta.
    expect(formulario.text()).toContain('Se suma al vencimiento actual, el 19 de diciembre.');
    await vi.waitFor(() =>
      expect(formulario.find('button[role="radio"][value="pro"]').exists()).toBe(true),
    );
    expect(
      formulario.find('button[role="radio"][value="restaurante"]').attributes('aria-checked'),
    ).toBe('true');
    // Cada plan dice lo que vale en el ciclo elegido.
    expect(formulario.text()).toContain('$\u00a0120.000 al mes');
    await formulario.find('button[role="radio"][value="pro"]').trigger('click');
    await formulario.find('button[role="radio"][value="anual"]').trigger('click');
    await formulario.find('input[maxlength="200"]').setValue('  Nequi, $2.190.000 ');
    await formulario.find('form').trigger('submit');

    expect(formulario.text()).toContain('$\u00a02.000.000 al año');

    await vi.waitFor(() =>
      expect(cuerpoEnviado('POST', '/negocios/actual/suscripcion/pagos')).toEqual({
        plan: 'pro',
        cicloPago: 'anual',
        nota: 'Nequi, $2.190.000',
      }),
    );
    expect(formulario.emitted('guardado')).toHaveLength(1);
  });

  it('un plan que ya no se ofrece sigue saliendo para renovarlo', async () => {
    simularBackend(fetchFalso, { 'GET /planes': () => CATALOGO });
    const formulario = await mountSuspended(FormularioPagoSuscripcion, {
      props: {
        suscripcion: suscripcion({ plan: 'fundador', nombrePlan: 'Fundador', enPrueba: false }),
      },
    });

    await vi.waitFor(() => expect(formulario.text()).toContain('Fundador'));
    expect(formulario.text()).toContain('Ya no se ofrece');
  });

  it('si estaba suspendida por la fecha, avisa que se cuenta desde hoy', async () => {
    simularBackend(fetchFalso, { 'GET /planes': () => CATALOGO });
    const formulario = await mountSuspended(FormularioPagoSuscripcion, {
      props: {
        suscripcion: suscripcion({
          venceEl: '2020-01-01',
          graciaHasta: '2020-01-04',
          diasRestantes: -500,
          estado: 'suspendida',
        }),
      },
    });

    expect(formulario.text()).toContain('el tiempo pagado se cuenta desde hoy');
  });

  it('al corregir, envía solo lo que cambió', async () => {
    simularBackend(fetchFalso, {
      'GET /planes': () => CATALOGO,
      'PATCH /negocios/actual/suscripcion': () => negocioCon(),
    });
    const formulario = await mountSuspended(FormularioAjusteSuscripcion, {
      props: { suscripcion: suscripcion() },
    });

    await formulario.find('input[type="date"]').setValue('2027-01-15');
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() =>
      expect(cuerpoEnviado('PATCH', '/negocios/actual/suscripcion')).toEqual({
        venceEl: '2027-01-15',
      }),
    );
  });

  it('apagar "En prueba" saca al negocio de la prueba con el ciclo elegido', async () => {
    simularBackend(fetchFalso, {
      'GET /planes': () => CATALOGO,
      'PATCH /negocios/actual/suscripcion': () => negocioCon(),
    });
    const formulario = await mountSuspended(FormularioAjusteSuscripcion, {
      props: { suscripcion: suscripcion() },
    });

    // En la prueba no se pregunta el ciclo.
    expect(formulario.text()).not.toContain('Pago');
    await formulario.find('button[role="switch"]').trigger('click');
    await vi.waitFor(() => expect(formulario.text()).toContain('Pago'));
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() =>
      expect(cuerpoEnviado('PATCH', '/negocios/actual/suscripcion')).toEqual({
        cicloPago: 'mensual',
      }),
    );
  });

  it('encender "En prueba" a un negocio que paga lo devuelve a la prueba', async () => {
    simularBackend(fetchFalso, {
      'GET /planes': () => CATALOGO,
      'PATCH /negocios/actual/suscripcion': () => negocioCon(),
    });
    const formulario = await mountSuspended(FormularioAjusteSuscripcion, {
      props: {
        suscripcion: suscripcion({ enPrueba: false, cicloPago: 'anual', estado: 'al_dia' }),
      },
    });

    await formulario.find('button[role="switch"]').trigger('click');
    await formulario.find('form').trigger('submit');

    await vi.waitFor(() =>
      expect(cuerpoEnviado('PATCH', '/negocios/actual/suscripcion')).toEqual({ enPrueba: true }),
    );
  });

  it('suspende la cuenta después de confirmar, y avisa', async () => {
    const suspendida = negocioCon(suscripcion({ suspendidaAMano: true, estado: 'suspendida' }));
    simularBackend(fetchFalso, { 'PATCH /negocios/actual/suscripcion': () => suspendida });
    const acciones = await mountSuspended(SuscripcionDeZenda, {
      props: { negocio: negocioCon() },
    });

    const suspender = acciones.findAll('button').find((boton) => boton.text() === 'Suspender');
    await suspender?.trigger('click');
    const dialogo = await dialogoCon('¿Suspender la cuenta?');
    expect(dialogo.textContent).toContain('Nadie del negocio podrá ingresar');
    // Antes de confirmar no se envía nada.
    expect(cuerpoEnviado('PATCH', '/negocios/actual/suscripcion')).toBeUndefined();

    [...dialogo.querySelectorAll('button')]
      .find((boton) => boton.textContent?.includes('Sí, suspender'))
      ?.click();

    await vi.waitFor(() =>
      expect(cuerpoEnviado('PATCH', '/negocios/actual/suscripcion')).toEqual({ suspendida: true }),
    );
    await vi.waitFor(() => expect(acciones.emitted('guardado')?.[0]).toEqual([suspendida]));
  });
});
