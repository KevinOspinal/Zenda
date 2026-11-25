-- S7 (SuperZenda): ventas hechas sin internet. La caja las guarda en el equipo y las envía al
-- volver la conexión, con la hora real en que se vendieron (cerrado_en). Esta marca permite
-- saber cuáles llegaron así (para la auditoría y el arqueo).
BEGIN;

ALTER TABLE pedidos ADD COLUMN sin_conexion BOOLEAN NOT NULL DEFAULT false;

COMMIT;
