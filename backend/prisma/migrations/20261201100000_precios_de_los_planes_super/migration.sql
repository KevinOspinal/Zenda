-- Precios de SuperZenda, decididos el 2026-11-24: unos $50.000 al mes por caja en los tres
-- planes (algo menos en Super Pro, por volumen). El anual cuesta 10 meses, como en Zenda.
-- - Super Esencial: $99.000 (tiendas de barrio: las más sensibles al precio).
-- - Super: $200.000.
-- - Super Pro: $380.000.
-- La caja adicional ($40.000 sugeridos) y el precio de fundador se dan con el precio
-- acordado de cada negocio en la consola. La factura electrónica irá aparte, por volumen.
-- Desde aquí, los precios se siguen cambiando en la consola.
BEGIN;

UPDATE "planes" SET "precio_mensual" = 99000, "precio_anual" = 990000
WHERE "clave" = 'super_esencial';

UPDATE "planes" SET "precio_mensual" = 200000, "precio_anual" = 2000000
WHERE "clave" = 'super';

UPDATE "planes" SET "precio_mensual" = 380000, "precio_anual" = 3800000
WHERE "clave" = 'super_pro';

COMMIT;
