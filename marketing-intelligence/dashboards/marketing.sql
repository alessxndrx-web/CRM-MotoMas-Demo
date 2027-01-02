SELECT fecha, campana, moneda, inversion, impresiones, alcance,
       impresiones::numeric / NULLIF(alcance, 0) AS frecuencia,
       1000 * inversion / NULLIF(impresiones, 0) AS cpm,
       100.0 * clics / NULLIF(impresiones, 0) AS ctr,
       inversion / NULLIF(clics, 0) AS cpc,
       conversaciones,
       inversion / NULLIF(conversaciones, 0) AS costo_conversacion
FROM reporting.campanas
ORDER BY fecha, campana;
