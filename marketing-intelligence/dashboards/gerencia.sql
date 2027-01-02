SELECT fecha, campana, sucursal, asesor, modelo, moneda, clase, inversion, ingresos, margen,
       CASE WHEN clase = 'determinista' THEN ingresos / NULLIF(inversion, 0) END AS roas,
       CASE WHEN clase = 'determinista' THEN (margen - inversion) / NULLIF(inversion, 0) END AS roi_margen,
       CASE WHEN clase = 'determinista' THEN margen - inversion END AS contribucion
FROM reporting.rentabilidad
ORDER BY fecha, moneda, clase;
