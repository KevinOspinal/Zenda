-- Planes de SuperZenda acomodados por tipo de supermercado y con usuarios coherentes con sus
-- cajas: cada caja abierta todo el día (unas 98 horas a la semana) necesita unas 2,3 personas
-- con la jornada de 42 horas, más supervisores, administración y el dueño.
-- - Super Esencial: tiendas de barrio y minimercados, hasta 2 cajas y 5 usuarios. Trae
--   inventario (proveedores y compras): una tienda le compra a distribuidores todos los días.
-- - Super: autoservicios y supermercados de barrio, hasta 4 cajas y 15 usuarios.
-- - Super Pro: supermercados medianos, hasta 8 cajas y 30 usuarios (antes ilimitados); si
--   necesita más, se le dan con el límite y el precio acordado del negocio en la consola.
-- Los precios no se tocan: se manejan desde la consola.
BEGIN;

UPDATE "planes"
SET "descripcion" = 'Tiendas de barrio y minimercados, hasta 2 cajas',
    "max_usuarios" = 5,
    "modulos" = CASE WHEN 'inventario' = ANY ("modulos") THEN "modulos"
                     ELSE array_prepend('inventario', "modulos") END
WHERE "clave" = 'super_esencial';

UPDATE "planes"
SET "descripcion" = 'Autoservicios y supermercados de barrio, hasta 4 cajas',
    "max_usuarios" = 15
WHERE "clave" = 'super';

UPDATE "planes"
SET "descripcion" = 'Supermercados medianos con varios turnos, hasta 8 cajas',
    "max_usuarios" = 30
WHERE "clave" = 'super_pro';

COMMIT;
