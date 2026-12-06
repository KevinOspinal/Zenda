-- Promociones también para los restaurantes (Zenda), con días de la semana y franja horaria (la
-- hora feliz): rigen según la hora en que se pidió cada plato. Vienen en el plan Pro (se cambia
-- desde la consola).

-- 1. Días de la semana (0 = domingo ... 6 = sábado; vacío: todos) y franja horaria (sin franja:
--    todo el día). La franja va completa o no va, y no empieza y termina a la misma hora.
ALTER TABLE "promociones"
  ADD COLUMN "dias_semana" SMALLINT[] NOT NULL DEFAULT '{}',
  ADD COLUMN "hora_desde" TIME(0),
  ADD COLUMN "hora_hasta" TIME(0);

ALTER TABLE "promociones"
  ADD CONSTRAINT "promociones_dias_semana_validos"
    CHECK ("dias_semana" <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::SMALLINT[]),
  ADD CONSTRAINT "promociones_franja_completa"
    CHECK (("hora_desde" IS NULL) = ("hora_hasta" IS NULL)),
  ADD CONSTRAINT "promociones_franja_con_duracion"
    CHECK ("hora_desde" IS NULL OR "hora_desde" <> "hora_hasta");

-- 2. El módulo de promociones en el plan Pro de los restaurantes.
UPDATE "planes" SET "modulos" = array_append("modulos", 'promociones')
  WHERE "clave" = 'pro' AND NOT ('promociones' = ANY ("modulos"));
