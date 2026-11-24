-- SuperZenda (S4): proveedores, compras con costo, cuentas por pagar y kardex.
-- - Proveedores del supermercado, con su plazo de crédito.
-- - Compras: suben las existencias y dejan al día el costo de cada producto. A crédito quedan
--   con saldo hasta que se paguen (pagos_proveedor).
-- - Kardex: cada movimiento de inventario guarda las existencias que dejó (saldo), su costo,
--   quién lo hizo y por qué. Los movimientos de antes quedan sin esos datos.
-- - Mermas (vencido, dañado, consumo interno) y conteos físicos como tipos de movimiento.
-- - Cada ítem vendido guarda el costo que tenía el producto, para el margen.
-- Las tablas nuevas llevan RLS (ver prisma/rls.sql).
-- CreateEnum
CREATE TYPE "causa_merma" AS ENUM ('vencido', 'danado', 'consumo_interno', 'otro');

-- CreateEnum
CREATE TYPE "forma_pago_compra" AS ENUM ('contado', 'credito');

-- AlterEnum (mermas y conteos)


ALTER TYPE "tipo_movimiento_inventario" ADD VALUE 'merma';
ALTER TYPE "tipo_movimiento_inventario" ADD VALUE 'conteo';

-- AlterTable
ALTER TABLE "items_pedido" ADD COLUMN     "costo_unitario" DECIMAL(14,2);

-- AlterTable
ALTER TABLE "movimientos_inventario" ADD COLUMN     "causa_merma" "causa_merma",
ADD COLUMN     "compra_id" UUID,
ADD COLUMN     "costo_unitario" DECIMAL(14,2),
ADD COLUMN     "motivo" VARCHAR(300),
ADD COLUMN     "saldo" DECIMAL(12,3),
ADD COLUMN     "usuario_id" UUID;

-- CreateTable
CREATE TABLE "proveedores" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "nit" VARCHAR(20),
    "contacto" VARCHAR(120),
    "telefono" VARCHAR(30),
    "plazo_dias" SMALLINT NOT NULL DEFAULT 0,
    "notas" VARCHAR(300),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proveedores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compras" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "proveedor_id" UUID NOT NULL,
    "numero_factura" VARCHAR(40),
    "total" DECIMAL(14,2) NOT NULL,
    "forma_pago" "forma_pago_compra" NOT NULL,
    "vence_el" DATE,
    "saldo" DECIMAL(14,2) NOT NULL,
    "notas" VARCHAR(300),
    "registrada_por" UUID NOT NULL,
    "clave_idempotencia" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "compras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "items_compra" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "compra_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "cantidad" DECIMAL(12,3) NOT NULL,
    "costo_unitario" DECIMAL(14,2) NOT NULL,
    "subtotal" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "items_compra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pagos_proveedor" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "compra_id" UUID NOT NULL,
    "monto" DECIMAL(14,2) NOT NULL,
    "metodo" "metodo_pago" NOT NULL,
    "nota" VARCHAR(200),
    "registrado_por" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pagos_proveedor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "proveedores_tenant_id_nombre_key" ON "proveedores"("tenant_id", "nombre");

-- CreateIndex
CREATE INDEX "compras_tenant_id_proveedor_id_creado_en_idx" ON "compras"("tenant_id", "proveedor_id", "creado_en");

-- CreateIndex
CREATE INDEX "compras_tenant_id_saldo_idx" ON "compras"("tenant_id", "saldo");

-- CreateIndex
CREATE UNIQUE INDEX "compras_tenant_id_clave_idempotencia_key" ON "compras"("tenant_id", "clave_idempotencia");

-- CreateIndex
CREATE INDEX "items_compra_tenant_id_compra_id_idx" ON "items_compra"("tenant_id", "compra_id");

-- CreateIndex
CREATE INDEX "items_compra_tenant_id_producto_id_idx" ON "items_compra"("tenant_id", "producto_id");

-- CreateIndex
CREATE INDEX "pagos_proveedor_tenant_id_compra_id_idx" ON "pagos_proveedor"("tenant_id", "compra_id");

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_compra_id_fkey" FOREIGN KEY ("compra_id") REFERENCES "compras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proveedores" ADD CONSTRAINT "proveedores_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compras" ADD CONSTRAINT "compras_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compras" ADD CONSTRAINT "compras_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "compras" ADD CONSTRAINT "compras_registrada_por_fkey" FOREIGN KEY ("registrada_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items_compra" ADD CONSTRAINT "items_compra_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items_compra" ADD CONSTRAINT "items_compra_compra_id_fkey" FOREIGN KEY ("compra_id") REFERENCES "compras"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items_compra" ADD CONSTRAINT "items_compra_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_proveedor" ADD CONSTRAINT "pagos_proveedor_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_proveedor" ADD CONSTRAINT "pagos_proveedor_compra_id_fkey" FOREIGN KEY ("compra_id") REFERENCES "compras"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_proveedor" ADD CONSTRAINT "pagos_proveedor_registrado_por_fkey" FOREIGN KEY ("registrado_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Reglas que la base cuida aunque el código falle.
ALTER TABLE "proveedores" ADD CONSTRAINT "proveedores_plazo_valido" CHECK ("plazo_dias" BETWEEN 0 AND 365);
ALTER TABLE "compras" ADD CONSTRAINT "compras_montos_validos" CHECK ("total" > 0 AND "saldo" >= 0 AND "saldo" <= "total");
-- De contado se paga al recibir; a crédito tiene fecha de pago.
ALTER TABLE "compras" ADD CONSTRAINT "compras_forma_de_pago" CHECK (
  ("forma_pago" = 'contado' AND "saldo" = 0 AND "vence_el" IS NULL)
  OR ("forma_pago" = 'credito' AND "vence_el" IS NOT NULL)
);
ALTER TABLE "items_compra" ADD CONSTRAINT "items_compra_valores_validos" CHECK ("cantidad" > 0 AND "costo_unitario" >= 0 AND "subtotal" >= 0);
ALTER TABLE "pagos_proveedor" ADD CONSTRAINT "pagos_proveedor_monto_positivo" CHECK ("monto" > 0);
