# 06 DATA MIGRATION

VERIFIED · prisma/crm-backfill.ts recibe CRM_ADMIN_ID y opcional CRM_BRANCH_ID. Modos preview, rehearse (revierte) y apply (100 por lote). src/server/crm/backfill.ts reconcilia expedientes, clientes activos, ventas, leads vinculados o pendientes y mensajes. No fusiona duplicados ni convierte usuarios o captaciones históricas. Ensayo 1 faltante, 1 creado y 0 al repetir.

f93560c · prisma/crm-intake.ts usa migrateIntake en src/server/crm/lead-migration.ts. Para crmtest local con un administrador y una sucursal sintéticos, definir CRM_ADMIN_ID y CRM_BRANCH_ID y ejecutar desde la raíz.

```sh
node --import ./prisma/smoke/register.mjs prisma/crm-intake.ts preview
node --import ./prisma/smoke/register.mjs prisma/crm-intake.ts rehearse
node --import ./prisma/smoke/register.mjs prisma/crm-intake.ts apply
```

Usar apply solo en una copia desechable tras contrastar ambos informes. Cada lote admite hasta 50 entradas. Pasar el valor next como argumento tras el modo para avanzar. Guardar conflicts en un destino restringido y revisarlos manualmente. Escanear desde el principio después de resolverlos. Se preservan Lead y sus vínculos. Se concilian clientes, expedientes, leads enlazados y totales de ventas, actividades y mensajes. Se corrige la edición involuntaria de updatedAt al enlazar actividades. El escaneo global por lote requiere una medición de coste. La reversión ensayada ocurre antes del commit.
