-- SuperZenda: devoluciones de productos de una venta cobrada (y los cambios).
-- - Cada devolución tiene su número (comprobante de devolución), dice de qué venta salen los
--   productos y de qué turno sale el efectivo, cuánto vale, cuánto sale del cajón y cuántos
--   puntos le corresponden al cliente.
-- - items_devolucion: cada producto devuelto, de qué línea de la venta sale y si llegó dañado.
-- - Los puntos que se ajustan por una devolución quedan como movimiento "devolucion".
-- Las tablas nuevas llevan RLS (ver prisma/rls.sql).


-- AlterEnum
ALTER TYPE "tipo_movimiento_puntos" ADD VALUE 'devolucion';

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "ultima_devolucion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "devoluciones" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "numero" INTEGER NOT NULL,
    "pedido_id" UUID NOT NULL,
    "turno_id" UUID NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "efectivo" DECIMAL(14,2) NOT NULL,
    "puntos_devueltos" INTEGER NOT NULL DEFAULT 0,
    "puntos_quitados" INTEGER NOT NULL DEFAULT 0,
    "motivo" VARCHAR(300) NOT NULL,
    "es_cambio" BOOLEAN NOT NULL DEFAULT false,
    "hecha_por" UUID NOT NULL,
    "autorizada_por" UUID NOT NULL,
    "encabezado" JSONB NOT NULL,
    "clave_idempotencia" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "devoluciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "items_devolucion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "devolucion_id" UUID NOT NULL,
    "item_pedido_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "cantidad" DECIMAL(12,3) NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "danado" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "items_devolucion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "devoluciones_tenant_id_pedido_id_idx" ON "devoluciones"("tenant_id", "pedido_id");

-- CreateIndex
CREATE INDEX "devoluciones_tenant_id_turno_id_idx" ON "devoluciones"("tenant_id", "turno_id");

-- CreateIndex
CREATE INDEX "devoluciones_tenant_id_creado_en_idx" ON "devoluciones"("tenant_id", "creado_en");

-- CreateIndex
CREATE UNIQUE INDEX "devoluciones_tenant_id_numero_key" ON "devoluciones"("tenant_id", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "devoluciones_tenant_id_clave_idempotencia_key" ON "devoluciones"("tenant_id", "clave_idempotencia");

-- CreateIndex
CREATE INDEX "items_devolucion_tenant_id_devolucion_id_idx" ON "items_devolucion"("tenant_id", "devolucion_id");

-- CreateIndex
CREATE INDEX "items_devolucion_item_pedido_id_idx" ON "items_devolucion"("item_pedido_id");

-- AddForeignKey
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_turno_id_fkey" FOREIGN KEY ("turno_id") REFERENCES "turnos_caja"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_hecha_por_fkey" FOREIGN KEY ("hecha_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_autorizada_por_fkey" FOREIGN KEY ("autorizada_por") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items_devolucion" ADD CONSTRAINT "items_devolucion_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items_devolucion" ADD CONSTRAINT "items_devolucion_devolucion_id_fkey" FOREIGN KEY ("devolucion_id") REFERENCES "devoluciones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items_devolucion" ADD CONSTRAINT "items_devolucion_item_pedido_id_fkey" FOREIGN KEY ("item_pedido_id") REFERENCES "items_pedido"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items_devolucion" ADD CONSTRAINT "items_devolucion_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Reglas que la base de datos también cuida.
ALTER TABLE "devoluciones" ADD CONSTRAINT "devoluciones_montos_validos" CHECK (
  "valor" > 0 AND "efectivo" >= 0 AND "efectivo" <= "valor"
  AND "puntos_devueltos" >= 0 AND "puntos_quitados" >= 0
);
ALTER TABLE "items_devolucion" ADD CONSTRAINT "items_devolucion_cantidad_valida" CHECK (
  "cantidad" > 0 AND "valor" >= 0
);
