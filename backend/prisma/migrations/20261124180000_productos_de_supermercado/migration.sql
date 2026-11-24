-- SuperZenda, productos de supermercado: códigos de barras, PLU de la balanza, unidad de venta
-- (por unidad o a granel), marca, costo y existencias mínimas. En los productos de los
-- restaurantes quedan vacíos: no cambia nada para ellos.
-- La política RLS de codigos_barras se crea en prisma/rls.sql.

-- 1. Cómo se vende: por unidad o a granel.
CREATE TYPE "unidad_venta" AS ENUM ('unidad', 'kilogramo', 'gramo', 'libra', 'litro');

-- 2. Los datos nuevos del producto.
ALTER TABLE "productos"
  ADD COLUMN "plu" VARCHAR(6),
  ADD COLUMN "unidad" "unidad_venta" NOT NULL DEFAULT 'unidad',
  ADD COLUMN "marca" VARCHAR(60),
  ADD COLUMN "costo" DECIMAL(14,2),
  ADD COLUMN "stock_minimo" DECIMAL(12,3);

-- El PLU no se repite en un negocio (varios productos sin PLU sí pueden convivir).
CREATE UNIQUE INDEX "productos_tenant_id_plu_key" ON "productos"("tenant_id", "plu");

-- 3. Los códigos de barras: un producto puede tener varios; un código, un solo producto.
CREATE TABLE "codigos_barras" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "codigo" VARCHAR(32) NOT NULL,

    CONSTRAINT "codigos_barras_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "codigos_barras_tenant_id_codigo_key" ON "codigos_barras"("tenant_id", "codigo");
CREATE INDEX "codigos_barras_tenant_id_producto_id_idx" ON "codigos_barras"("tenant_id", "producto_id");

ALTER TABLE "codigos_barras" ADD CONSTRAINT "codigos_barras_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "codigos_barras" ADD CONSTRAINT "codigos_barras_producto_id_fkey"
  FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
