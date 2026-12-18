# 05 DATA MODEL

IMPLEMENTED · prisma/migrations/20261218000100_commercial_workspace/migration.sql amplía users, customers, customer_files y whatsapp_messages. DeskReview y _CommercialBranches separan supervisión y permisos. registrationKey e initialFor únicos anulables. Revisar referencias escalares sin FK antes de producción.

IMPLEMENTED · b6c4c19 agrega 20261218000200_channels, MessagingLine con sede opcional, PendingMessageStatus por número, mensaje y estado, dos índices de historial y mediaId/mediaType. El despliegue de 63 migraciones se ensayó en PostgreSQL aislado. Medir bloqueos de creación de índices a escala.
