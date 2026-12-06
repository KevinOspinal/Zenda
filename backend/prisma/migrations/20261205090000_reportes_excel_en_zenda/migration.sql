-- Reportes en Excel también para los restaurantes (Zenda): el informe del periodo con ventas por
-- día, platos, opciones, meseros y propinas, domicilios, cierres de caja, medios de pago, y
-- anulaciones, mermas y gastos. Viene en el plan Pro (se cambia desde la consola). Solo es una
-- clave de módulo: no hay tablas nuevas.
UPDATE "planes" SET "modulos" = array_append("modulos", 'reportes_excel')
  WHERE "clave" = 'pro' AND NOT ('reportes_excel' = ANY ("modulos"));
