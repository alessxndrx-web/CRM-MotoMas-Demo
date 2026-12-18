# 13 TEST MATRIX

VERIFIED parcial · prisma/smoke/workspace.ts probó carrera de registro, perfil, búsqueda, tarea, nota privada, denegación de sede, eco duplicado, conflicto de traslado, doble confirmación, conservación de mensajes, archivo, restauración, fallo transaccional, rollback y revocación. workspace-browser.ts comprobó alta y persistencia tras recarga. Faltan red inestable, reversión administrativa, grandes volúmenes y validación externa.

Las 28 suites del corte se enumeran en results.json. Las comprobaciones de la fase 10 usan transporte simulado. Las fases 1 a 16, sus límites y su trazabilidad se detallan en el capítulo 21. No se certifica cobertura exhaustiva.
