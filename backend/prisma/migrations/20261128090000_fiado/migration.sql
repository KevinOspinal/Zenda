-- SuperZenda (S5): fiado.
-- - Cada cliente puede tener un cupo de fiado (null = no se le fía) y lleva lo que debe.
-- - "fiado" es un método de pago: la venta queda en la cuenta del cliente, no entra plata.
-- - movimientos_fiado es la cuenta de cada cliente: ventas fiadas, abonos y anulaciones, con
--   lo que quedó debiendo. Los abonos guardan el turno de caja: el efectivo entra a ese cajón.
-- La tabla nueva lleva RLS (ver prisma/rls.sql).
-- CreateEnum
CREATE TYPE "tipo_movimiento_fiado" AS ENUM ('venta', 'abono', 'anulacion');

-- AlterEnum
ALTER TYPE "metodo_pago" ADD VALUE 'fiado';

-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "cupo_fiado" DECIMAL(14,2),
ADD COLUMN     "saldo_fiado" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "movimientos_fiado" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "tipo" "tipo_movimiento_fiado" NOT NULL,
    "monto" DECIMAL(14,2) NOT NULL,
    "saldo" DECIMAL(14,2) NOT NULL,
    "pedido_id" UUID,
    "metodo" "metodo_pago",
    "turno_id" UUID,
    "nota" VARCHAR(200),
    "usuario_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_fiado_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "movimientos_fiado_tenant_id_cliente_id_creado_en_idx" ON "movimientos_fiado"("tenant_id", "cliente_id", "creado_en");

-- CreateIndex
CREATE INDEX "movimientos_fiado_turno_id_idx" ON "movimientos_fiado"("turno_id");

-- AddForeignKey
ALTER TABLE "movimientos_fiado" ADD CONSTRAINT "movimientos_fiado_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_fiado" ADD CONSTRAINT "movimientos_fiado_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_fiado" ADD CONSTRAINT "movimientos_fiado_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_fiado" ADD CONSTRAINT "movimientos_fiado_turno_id_fkey" FOREIGN KEY ("turno_id") REFERENCES "turnos_caja"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_fiado" ADD CONSTRAINT "movimientos_fiado_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- El cupo y lo que se debe nunca son negativos.
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_cupo_fiado_no_negativo" CHECK ("cupo_fiado" IS NULL OR "cupo_fiado" >= 0);
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_saldo_fiado_no_negativo" CHECK ("saldo_fiado" >= 0);
