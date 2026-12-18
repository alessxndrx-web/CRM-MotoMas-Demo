# 16 ROLLBACK PLAN

PROPOSED · Detener escrituras, conservar respaldo y exportar cambios posteriores por ID y lote. Volver al binario anterior conservando columnas solo tras bloquear el alcance global heredado de Call Center. Reconciliar operaciones posteriores antes de compensar. No borrar archivos usados ni sobrescribir ventas. VERIFIED solo rollback transaccional de backfill y alta fallida.

VERIFIED parcial · intake.ts verifica rehearse y reejecución. Ante incidentes detener lotes, apagar canales y congelar asignaciones. Conservar las dos migraciones aditivas. Ensayar restauración en otra base, comparar ventas, claves, actividades y mensajes y conciliar cambios posteriores por auditorías INTAKE_BATCH e INTAKE_MIGRATED. Pendiente probar recuperación posterior al commit. Evitar revertir a permisos globales heredados.
