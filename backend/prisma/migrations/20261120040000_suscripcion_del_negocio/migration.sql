-- Suscripción de cada negocio a Zenda: plan, ciclo de pago, último día pagado y suspensión a
-- mano. El estado (al día, por vencer, vencida, suspendida) se calcula con la fecha en el
-- backend (src/modules/negocios/suscripcion.js); no se guarda.
--
-- Los negocios que ya existen quedan en prueba por 1 mes desde hoy (hora de Colombia), igual
-- que uno nuevo. El administrador de Zenda les registra el pago o les corrige la fecha.

-- CreateEnum
CREATE TYPE "plan_suscripcion" AS ENUM ('prueba', 'esencial', 'restaurante', 'pro');

-- CreateEnum
CREATE TYPE "ciclo_pago" AS ENUM ('mensual', 'anual');

-- El plan era un texto libre ("demo") que nada usaba: pasa a la lista de planes como prueba.
ALTER TABLE "tenants" ALTER COLUMN "plan" DROP DEFAULT;
ALTER TABLE "tenants" ALTER COLUMN "plan" TYPE "plan_suscripcion" USING 'prueba'::"plan_suscripcion";
ALTER TABLE "tenants" ALTER COLUMN "plan" SET DEFAULT 'prueba';

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "ciclo_pago" "ciclo_pago",
ADD COLUMN     "suspendida" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vence_el" DATE NOT NULL DEFAULT ((timezone('America/Bogota'::text, now()))::date + '1 mon'::interval);
