-- S3 de SuperZenda: varias cajas, retiros y egresos.
--
-- Un supermercado tiene varias cajas físicas (Caja 1, Caja 2...) y cada turno es de una caja:
-- puede haber un turno abierto en cada una al mismo tiempo. Los restaurantes no cambian: su
-- turno no tiene caja y siguen teniendo un solo turno abierto a la vez.

-- 1. Movimientos del efectivo que no son ventas.
CREATE TYPE "tipo_movimiento_caja" AS ENUM ('retiro', 'egreso', 'apertura_cajon');

-- 2. Límite de cajas del plan y el propio de cada negocio (null = el del plan).
ALTER TABLE "planes"
  ADD COLUMN "max_cajas" INTEGER,
  ADD CONSTRAINT "planes_max_cajas_check" CHECK ("max_cajas" IS NULL OR "max_cajas" >= 1);
ALTER TABLE "tenants"
  ADD COLUMN "max_cajas" INTEGER,
  ADD CONSTRAINT "tenants_max_cajas_check" CHECK ("max_cajas" IS NULL OR "max_cajas" >= 1);

-- Los planes de SuperZenda (se cambian desde la consola).
UPDATE "planes" SET "max_cajas" = 2 WHERE "clave" = 'super_esencial';
UPDATE "planes" SET "max_cajas" = 4 WHERE "clave" = 'super';
UPDATE "planes" SET "max_cajas" = 8 WHERE "clave" = 'super_pro';

-- 3. Las cajas físicas.
CREATE TABLE "cajas" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "nombre" VARCHAR(40) NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cajas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "cajas_tenant_id_nombre_key" ON "cajas"("tenant_id", "nombre");
ALTER TABLE "cajas" ADD CONSTRAINT "cajas_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 4. Cada turno de un supermercado es de una caja.
ALTER TABLE "turnos_caja" ADD COLUMN "caja_id" UUID;
CREATE INDEX "turnos_caja_caja_id_abierto_en_idx" ON "turnos_caja"("caja_id", "abierto_en");
ALTER TABLE "turnos_caja" ADD CONSTRAINT "turnos_caja_caja_id_fkey" FOREIGN KEY ("caja_id") REFERENCES "cajas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Los supermercados que ya existen quedan con "Caja 1" y sus turnos pasan a ella.
INSERT INTO "cajas" ("tenant_id", "nombre")
  SELECT "id", 'Caja 1' FROM "tenants" WHERE "tipo_negocio" = 'supermercado';
UPDATE "turnos_caja" AS t SET "caja_id" = c."id"
  FROM "cajas" AS c
  WHERE c."tenant_id" = t."tenant_id";

-- 5. Turnos abiertos:
--    - Restaurantes (sin caja): uno por negocio, como hasta ahora.
--    - Supermercados: uno por caja, y una persona no tiene dos cajas abiertas a la vez.
DROP INDEX "turnos_caja_un_turno_abierto";
CREATE UNIQUE INDEX "turnos_caja_un_turno_abierto" ON "turnos_caja"("tenant_id")
  WHERE "cerrado_en" IS NULL AND "caja_id" IS NULL;
CREATE UNIQUE INDEX "turnos_caja_un_turno_abierto_por_caja" ON "turnos_caja"("caja_id")
  WHERE "cerrado_en" IS NULL AND "caja_id" IS NOT NULL;
CREATE UNIQUE INDEX "turnos_caja_un_turno_abierto_por_persona" ON "turnos_caja"("tenant_id", "abierto_por")
  WHERE "cerrado_en" IS NULL AND "caja_id" IS NOT NULL;

-- 6. Retiros, egresos y aperturas del cajón de cada turno.
CREATE TABLE "movimientos_caja" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "turno_id" UUID NOT NULL,
    "tipo" "tipo_movimiento_caja" NOT NULL,
    "monto" DECIMAL(14,2),
    "motivo" VARCHAR(200),
    "hecho_por" UUID NOT NULL,
    "autorizado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_caja_pkey" PRIMARY KEY ("id"),
    -- Los retiros y egresos llevan un monto positivo; abrir el cajón no mueve dinero.
    CONSTRAINT "movimientos_caja_monto_check" CHECK (
      ("tipo" = 'apertura_cajon' AND "monto" IS NULL)
      OR ("tipo" <> 'apertura_cajon' AND "monto" > 0)
    )
);
CREATE INDEX "movimientos_caja_tenant_id_turno_id_idx" ON "movimientos_caja"("tenant_id", "turno_id");
ALTER TABLE "movimientos_caja" ADD CONSTRAINT "movimientos_caja_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimientos_caja" ADD CONSTRAINT "movimientos_caja_turno_id_fkey" FOREIGN KEY ("turno_id") REFERENCES "turnos_caja"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimientos_caja" ADD CONSTRAINT "movimientos_caja_hecho_por_fkey" FOREIGN KEY ("hecho_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "movimientos_caja" ADD CONSTRAINT "movimientos_caja_autorizado_por_fkey" FOREIGN KEY ("autorizado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- El RLS de cajas y movimientos_caja está en prisma/rls.sql (se aplica después de migrar).
