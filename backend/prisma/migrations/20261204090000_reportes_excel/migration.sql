-- Reportes en Excel de SuperZenda: el informe del periodo (ventas, productos, margen, cierres de
-- caja, medios de pago y devoluciones) para descargar. Viene en los planes Super y Super Pro (se
-- cambia desde la consola). Solo es una clave de módulo: no hay tablas nuevas.
UPDATE "planes" SET "modulos" = array_append("modulos", 'reportes_excel')
  WHERE "clave" IN ('super', 'super_pro') AND NOT ('reportes_excel' = ANY ("modulos"));
