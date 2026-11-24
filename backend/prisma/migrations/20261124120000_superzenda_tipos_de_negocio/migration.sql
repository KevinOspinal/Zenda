-- SuperZenda: Zenda atiende dos tipos de negocio en el mismo sistema (ver src/config/nichos.js).
-- - restaurante: Zenda, para restaurantes, cafeterías, heladerías y hamburgueserías.
-- - supermercado: SuperZenda, para supermercados y minimercados.
-- Los negocios y los planes que ya existen son de restaurantes: no cambia nada para ellos.

-- 1. El tipo de negocio.
CREATE TYPE "tipo_negocio" AS ENUM ('restaurante', 'supermercado');

ALTER TABLE "tenants" ADD COLUMN "tipo_negocio" "tipo_negocio" NOT NULL DEFAULT 'restaurante';
ALTER TABLE "planes" ADD COLUMN "tipo_negocio" "tipo_negocio" NOT NULL DEFAULT 'restaurante';

-- 2. Los planes de SuperZenda. Los precios y lo que trae cada uno se cambian desde la consola.
--    Sus módulos propios (proveedores, fiado, promociones...) se agregan cuando existan.
INSERT INTO "planes" ("clave", "nombre", "descripcion", "precio_mensual", "precio_anual", "max_usuarios", "modulos", "orden", "tipo_negocio") VALUES
  ('super_esencial', 'Super Esencial', 'Minimercados de 1 o 2 cajas', 150000, 1500000, 6,
    ARRAY[]::TEXT[], 4, 'supermercado'),
  ('super', 'Super', 'Supermercados de 3 a 4 cajas', 250000, 2500000, 15,
    ARRAY['inventario', 'clientes', 'reportes'], 5, 'supermercado'),
  ('super_pro', 'Super Pro', 'Supermercados con mucho movimiento y varios turnos', 380000, 3800000, NULL,
    ARRAY['inventario', 'clientes', 'reportes', 'auditoria', 'historial_caja'], 6, 'supermercado');
