-- S2 de SuperZenda: la caja rápida.

-- El rol supervisor (solo SuperZenda): vende, cobra, maneja la caja y autoriza con su PIN.
ALTER TYPE "rol_usuario" ADD VALUE 'supervisor';

-- PIN de autorización de cada usuario (solo su hash) y su bloqueo por intentos fallidos.
ALTER TABLE "usuarios"
  ADD COLUMN "pin_hash" TEXT,
  ADD COLUMN "intentos_pin" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "pin_bloqueado_hasta" TIMESTAMPTZ(6);

-- Productos que salen en las teclas rápidas de la caja.
ALTER TABLE "productos" ADD COLUMN "tecla_rapida" BOOLEAN NOT NULL DEFAULT false;

-- Dígitos del PLU en las etiquetas de la balanza (EAN-13 que empieza por 2).
ALTER TABLE "tenants"
  ADD COLUMN "balanza_digitos_plu" SMALLINT NOT NULL DEFAULT 5,
  ADD CONSTRAINT "tenants_balanza_digitos_plu_check" CHECK ("balanza_digitos_plu" BETWEEN 4 AND 6);
