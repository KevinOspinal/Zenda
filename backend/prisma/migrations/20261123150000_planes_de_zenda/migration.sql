-- Planes de Zenda con módulos, y planes personalizados por negocio.
--
-- 1. Catálogo de planes (tabla de Zenda, sin tenant_id): precio, límite de usuarios y módulos
--    que incluye. Empieza con los tres planes de la página de ventas; el anual vale 10 meses.
-- 2. El plan de cada negocio pasa de una lista fija a una clave del catálogo. La prueba deja
--    de ser un plan: es un estado (sin ciclo de pago) en el que el negocio prueba un plan. Los
--    negocios que estaban en prueba quedan probando Restaurante; los que pagaron conservan su
--    plan.
-- 3. Ajustes por negocio: módulos agregados o quitados, límite de usuarios y precio acordado.

-- 1. Catálogo de planes.
CREATE TABLE "planes" (
    "clave" VARCHAR(40) NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "descripcion" VARCHAR(200),
    "precio_mensual" DECIMAL(14,2) NOT NULL,
    "precio_anual" DECIMAL(14,2) NOT NULL,
    "max_usuarios" INTEGER,
    "modulos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "archivado" BOOLEAN NOT NULL DEFAULT false,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planes_pkey" PRIMARY KEY ("clave"),
    -- La clave va en minúsculas, sin espacios ni tildes: "restaurante", "cafeteria_plus".
    CONSTRAINT "planes_clave_valida" CHECK ("clave" ~ '^[a-z0-9_]{2,40}$'),
    CONSTRAINT "planes_precios_no_negativos" CHECK ("precio_mensual" >= 0 AND "precio_anual" >= 0),
    CONSTRAINT "planes_max_usuarios_positivo" CHECK ("max_usuarios" IS NULL OR "max_usuarios" > 0),
    CONSTRAINT "planes_modulos_no_nulos" CHECK ("modulos" IS NOT NULL)
);

INSERT INTO "planes" ("clave", "nombre", "descripcion", "precio_mensual", "precio_anual", "max_usuarios", "modulos", "orden") VALUES
  ('esencial', 'Esencial', 'Cafeterías y negocios pequeños', 70000, 700000, 3,
    ARRAY[]::TEXT[], 1),
  ('restaurante', 'Restaurante', 'Restaurantes con meseros, cocina y domicilios', 120000, 1200000, 10,
    ARRAY['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes'], 2),
  ('pro', 'Pro', 'Negocios con mucho movimiento y varios turnos', 200000, 2000000, NULL,
    ARRAY['domicilios', 'avisos_mesero', 'inventario', 'clientes', 'reportes', 'auditoria', 'historial_caja'], 3);

-- 2. El plan del negocio pasa a ser una clave del catálogo. La prueba no tiene ciclo de pago
--    (se asegura antes de convertir, por si algún negocio en prueba lo tenía).
UPDATE "tenants" SET "ciclo_pago" = NULL WHERE "plan" = 'prueba';

ALTER TABLE "tenants" ALTER COLUMN "plan" DROP DEFAULT;
ALTER TABLE "tenants" ALTER COLUMN "plan" TYPE VARCHAR(40)
  USING (CASE WHEN "plan" = 'prueba' THEN 'restaurante' ELSE "plan"::TEXT END);
ALTER TABLE "tenants" ALTER COLUMN "plan" SET DEFAULT 'restaurante';

DROP TYPE "plan_suscripcion";

ALTER TABLE "tenants" ADD CONSTRAINT "tenants_plan_fkey" FOREIGN KEY ("plan") REFERENCES "planes"("clave") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3. Ajustes del plan para cada negocio.
ALTER TABLE "tenants" ADD COLUMN "modulos_agregados" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "modulos_quitados" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "max_usuarios" INTEGER,
ADD COLUMN "precio_acordado" DECIMAL(14,2);

ALTER TABLE "tenants" ADD CONSTRAINT "tenants_modulos_no_nulos" CHECK ("modulos_agregados" IS NOT NULL AND "modulos_quitados" IS NOT NULL),
ADD CONSTRAINT "tenants_max_usuarios_positivo" CHECK ("max_usuarios" IS NULL OR "max_usuarios" > 0),
ADD CONSTRAINT "tenants_precio_acordado_no_negativo" CHECK ("precio_acordado" IS NULL OR "precio_acordado" >= 0);
