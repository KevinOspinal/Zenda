-- Super Esencial pasa a 1 caja (quien tenga 2 paga una caja adicional con el precio acordado)
-- y a cambio trae el tablero del dueño: ventas del día, productos estrella y ganancia por
-- producto (módulo reportes). Decidido el 2026-11-24 con la presentación nueva de los planes.
BEGIN;

UPDATE "planes"
SET "max_cajas" = 1,
    "descripcion" = 'Tiendas de barrio y minimercados, 1 caja',
    "modulos" = CASE WHEN 'reportes' = ANY ("modulos") THEN "modulos"
                     ELSE array_append("modulos", 'reportes') END
WHERE "clave" = 'super_esencial';

COMMIT;
