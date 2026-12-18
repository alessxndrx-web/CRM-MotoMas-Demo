# 19 CHANGELOG

VERIFIED · Historial local crm2 de src, prisma, docs y package.json. ZIP incluye los demás originales. El parche ya está incorporado.

2634df1 Wait for test server and reconcile audit fixture cleanup
b6b3136 Provide intake queue, audited archival, backfill and integration coverage
3dabd81 Scope call center, add desk actions, conversation handling and team transfer preview
9d7d78e Create initial case, task and audit atomically with a single registration
3e5eb3c Record archive baseline and preservation criteria
45c4812 baseline

## 719abb4 Enforce active branch and responsibility on CRM reads, notifications and transfers

- prisma/smoke/crmaud2-ficha-avisos-paginacion.ts
- prisma/smoke/workspace.ts
- src/server/analytics/queries.ts
- src/server/crm/actions.ts
- src/server/crm/queries.ts
- src/server/crm/scope.ts
- src/server/crm/team.ts
- src/server/expedientes/queries.ts
- src/server/notifications/actions.ts
- src/server/operations/actions.ts
- src/server/operations/queries.ts
- src/server/payments/actions.ts
- src/server/payments/queries.ts

## f93560c Migrate unambiguous intake in reversible batches without rewriting event dates

- prisma/crm-intake.ts
- prisma/smoke/intake.ts
- src/server/crm/lead-migration.ts
- src/server/crm/shared.ts

## b6c4c19 Route WhatsApp by authorized line and reconcile early receipts

- prisma/migrations/20261218000200_channels/migration.sql
- prisma/schema.prisma
- prisma/smoke/lines.ts
- prisma/smoke/meta2-whatsapp.ts
- prisma/smoke/workspace-browser.ts
- src/app/(operations)/panel/clientes/[customerId]/page.tsx
- src/app/(operations)/panel/clientes/atencion/page.tsx
- src/app/(operations)/panel/clientes/equipo/lines.tsx
- src/app/(operations)/panel/clientes/equipo/page.tsx
- src/app/(operations)/panel/leads/page.tsx
- src/features/operations/modules/customers-db/desk-form.tsx
- src/features/operations/modules/customers-db/desk.tsx
- src/features/operations/modules/leads-db/leads-db-panel.tsx
- src/server/crm/actions.ts
- src/server/meta/log.ts
- src/server/whatsapp/actions.ts
- src/server/whatsapp/client.ts
- src/server/whatsapp/lines.ts
- src/server/whatsapp/payload.ts
- src/server/whatsapp/service.ts

## 040bdf3 Measure human response, finish tasks and protect customer attachments and case links

- prisma/smoke/lines.ts
- prisma/smoke/workspace-browser.ts
- prisma/smoke/workspace.ts
- src/app/(operations)/panel/clientes/atencion/page.tsx
- src/app/(operations)/panel/expedientes/page.tsx
- src/app/(operations)/panel/leads/page.tsx
- src/app/api/crm/adjuntos/[messageId]/route.ts
- src/data/operations/users.ts
- src/features/operations/modules/customers-db/customer-detail-panel.tsx
- src/features/operations/modules/customers-db/desk.tsx
- src/features/operations/modules/dashboard-db/dashboard-db-panel.tsx
- src/server/crm/desk.ts
- src/server/whatsapp/client.ts
- src/server/whatsapp/metrics.ts
- src/server/whatsapp/service.ts

cc250b3 · prisma/smoke/workspace-browser.ts espera a que termine la redirección de Next antes de verificar la URL.

5e13df4 · Traslados de motos por sede para líderes de ventas. Ver capítulo 22 para pruebas, límites y recuperación.

4a15605 · Selector de financieras en el alta y la negociación. Evidencias y alcance en el capítulo 23.
