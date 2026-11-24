-- El fiado se cambió por puntos por compra (SuperZenda). El fiado nunca llegó a producción;
-- si en una base de desarrollo quedó algún pago fiado, pasa a 'otro' para poder quitar el método.
-- Todo en una sola transacción: si algo falla, la base queda como estaba.
BEGIN;

UPDATE "pagos" SET "metodo" = 'otro' WHERE "metodo"::text = 'fiado';

-- Primero se borra la cuenta de fiado: su columna "metodo" usa el tipo metodo_pago, que cambia.
DROP TABLE "movimientos_fiado";

-- CreateEnum
CREATE TYPE "tipo_movimiento_puntos" AS ENUM ('ganados', 'usados', 'anulacion');

-- AlterEnum
CREATE TYPE "metodo_pago_new" AS ENUM ('efectivo', 'tarjeta', 'transferencia', 'otro', 'puntos');
ALTER TABLE "pagos_proveedor" ALTER COLUMN "metodo" TYPE "metodo_pago_new" USING ("metodo"::text::"metodo_pago_new");
ALTER TABLE "pagos" ALTER COLUMN "metodo" TYPE "metodo_pago_new" USING ("metodo"::text::"metodo_pago_new");
ALTER TYPE "metodo_pago" RENAME TO "metodo_pago_old";
ALTER TYPE "metodo_pago_new" RENAME TO "metodo_pago";
DROP TYPE "public"."metodo_pago_old";

-- AlterTable
ALTER TABLE "clientes" DROP COLUMN "cupo_fiado",
DROP COLUMN "saldo_fiado",
ADD COLUMN     "puntos" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "pesos_por_punto" DECIMAL(14,2),
ADD COLUMN     "valor_del_punto" DECIMAL(14,2);

-- DropEnum
DROP TYPE "tipo_movimiento_fiado";

-- CreateTable
CREATE TABLE "movimientos_puntos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id" UUID NOT NULL,
    "cliente_id" UUID NOT NULL,
    "tipo" "tipo_movimiento_puntos" NOT NULL,
    "puntos" INTEGER NOT NULL,
    "saldo" INTEGER NOT NULL,
    "pedido_id" UUID,
    "usuario_id" UUID NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_puntos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "movimientos_puntos_tenant_id_cliente_id_creado_en_idx" ON "movimientos_puntos"("tenant_id", "cliente_id", "creado_en");

-- CreateIndex
CREATE INDEX "movimientos_puntos_pedido_id_idx" ON "movimientos_puntos"("pedido_id");

-- AddForeignKey
ALTER TABLE "movimientos_puntos" ADD CONSTRAINT "movimientos_puntos_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_puntos" ADD CONSTRAINT "movimientos_puntos_cliente_id_fkey" FOREIGN KEY ("cliente_id") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_puntos" ADD CONSTRAINT "movimientos_puntos_pedido_id_fkey" FOREIGN KEY ("pedido_id") REFERENCES "pedidos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_puntos" ADD CONSTRAINT "movimientos_puntos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Los puntos nunca quedan en negativo, y las reglas del programa son mayores que cero.
ALTER TABLE "clientes" ADD CONSTRAINT "clientes_puntos_no_negativos" CHECK ("puntos" >= 0);
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_pesos_por_punto_positivo" CHECK ("pesos_por_punto" IS NULL OR "pesos_por_punto" > 0);
ALTER TABLE "tenants" ADD CONSTRAINT "tenants_valor_del_punto_positivo" CHECK ("valor_del_punto" IS NULL OR "valor_del_punto" > 0);

COMMIT;
