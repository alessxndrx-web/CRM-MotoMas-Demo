SELECT fecha, sucursal, asesor, leads, calificados, cotizaciones, ventas,
       primera_respuesta_seg, pendientes, seguimientos, financiamiento,
       100.0 * ventas / NULLIF(leads, 0) AS conversion_pct
FROM reporting.operacion
ORDER BY fecha, sucursal, asesor;
