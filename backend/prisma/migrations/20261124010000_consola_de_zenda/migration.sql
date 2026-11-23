-- Consola de Zenda: las cuentas del equipo de Zenda, sus sesiones y el historial de lo que hacen.
--
-- Son tablas de Zenda, no de un negocio: no llevan tenant_id ni RLS (como tenants y planes).
-- Lo que la consola hace dentro de un negocio pasa por RLS igual que la app.
--
-- 1. Cuentas de Zenda: aparte de los usuarios de los negocios, con su propio ingreso.
-- 2. Sesiones de la consola: el hash de cada refresh token, para poder revocarlo.
-- 3. Historial de la consola: solo admite inserciones (ver prisma/rls.sql).
-- 4. La auditoría de un negocio puede venir de una cuenta de Zenda (nunca de las dos a la vez).

-- 1. Cuentas de Zenda.
CREATE TABLE "cuentas_zenda" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nombre" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "intentos_fallidos" INTEGER NOT NULL DEFAULT 0,
    "bloqueada_hasta" TIMESTAMPTZ(6),
    "ultimo_ingreso" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cuentas_zenda_pkey" PRIMARY KEY ("id"),
    -- El correo se guarda en minúsculas para que el ingreso no dependa de cómo se escriba.
    CONSTRAINT "cuentas_zenda_email_en_minusculas" CHECK ("email" = lower("email"))
);

CREATE UNIQUE INDEX "cuentas_zenda_email_key" ON "cuentas_zenda"("email");

-- 2. Sesiones de la consola.
CREATE TABLE "sesiones_zenda" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cuenta_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "revocada_en" TIMESTAMPTZ(6),
    "rotada" BOOLEAN NOT NULL DEFAULT false,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sesiones_zenda_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sesiones_zenda_token_hash_key" ON "sesiones_zenda"("token_hash");
CREATE INDEX "sesiones_zenda_cuenta_id_idx" ON "sesiones_zenda"("cuenta_id");

ALTER TABLE "sesiones_zenda" ADD CONSTRAINT "sesiones_zenda_cuenta_id_fkey" FOREIGN KEY ("cuenta_id") REFERENCES "cuentas_zenda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3. Historial de la consola.
CREATE TABLE "historial_zenda" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "cuenta_id" UUID NOT NULL,
    "accion" VARCHAR(60) NOT NULL,
    "entidad" VARCHAR(60) NOT NULL,
    "entidad_id" VARCHAR(64),
    "detalle" JSONB,
    "fecha" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "historial_zenda_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "historial_zenda_fecha_idx" ON "historial_zenda"("fecha");
CREATE INDEX "historial_zenda_entidad_entidad_id_fecha_idx" ON "historial_zenda"("entidad", "entidad_id", "fecha");

ALTER TABLE "historial_zenda" ADD CONSTRAINT "historial_zenda_cuenta_id_fkey" FOREIGN KEY ("cuenta_id") REFERENCES "cuentas_zenda"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 4. Auditoría hecha desde la consola.
ALTER TABLE "auditoria" ADD COLUMN "cuenta_zenda_id" UUID;

ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_cuenta_zenda_id_fkey" FOREIGN KEY ("cuenta_zenda_id") REFERENCES "cuentas_zenda"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_un_solo_autor" CHECK ("usuario_id" IS NULL OR "cuenta_zenda_id" IS NULL);
