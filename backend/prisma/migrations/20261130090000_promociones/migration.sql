-- Promociones de SuperZenda: se aplican solas en la caja (ver promociones/calculoPromociones.js).
BEGIN;

-- CreateEnum
CREATE TYPE "tipo_promocion" AS ENUM ('descuento', 'lleve_pague', 'precio_por_cantidad');

-- AlterTable
ALTER TABLE "items_pedido" ADD COLUMN     "descuento" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "promocion_id" UUID;

-- CreateTable
CREATE TABLE "promociones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "tipo" "tipo_promocion" NOT NULL,
    "porcentaje" DECIMAL(5,2),
    "lleve" SMALLINT,
    "pague" SMALLINT,
    "cantidad_minima" DECIMAL(12,3),
    "precio_promocion" DECIMAL(14,2),
    "desde" DATE,
    "hasta" DATE,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promociones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "promociones_tenant_id_producto_id_idx" ON "promociones"("tenant_id", "producto_id");

-- AddForeignKey
ALTER TABLE "items_pedido" ADD CONSTRAINT "items_pedido_promocion_id_fkey" FOREIGN KEY ("promocion_id") REFERENCES "promociones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promociones" ADD CONSTRAINT "promociones_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promociones" ADD CONSTRAINT "promociones_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Reglas que la base de datos también cuida.
ALTER TABLE "items_pedido" ADD CONSTRAINT "items_pedido_descuento_valido" CHECK ("descuento" >= 0 AND "descuento" <= "precio_unitario" * "cantidad");
ALTER TABLE "promociones" ADD CONSTRAINT "promociones_datos_del_tipo" CHECK (
  ("tipo" = 'descuento' AND "porcentaje" > 0 AND "porcentaje" < 100)
  OR ("tipo" = 'lleve_pague' AND "pague" >= 1 AND "lleve" > "pague")
  OR ("tipo" = 'precio_por_cantidad' AND "cantidad_minima" > 0 AND "precio_promocion" > 0)
);
ALTER TABLE "promociones" ADD CONSTRAINT "promociones_fechas_en_orden" CHECK ("desde" IS NULL OR "hasta" IS NULL OR "desde" <= "hasta");

-- El módulo de promociones viene en los planes Super y Super Pro (se cambia desde la consola).
UPDATE "planes" SET "modulos" = array_append("modulos", 'promociones')
  WHERE "clave" IN ('super', 'super_pro') AND NOT ('promociones' = ANY ("modulos"));

COMMIT;
