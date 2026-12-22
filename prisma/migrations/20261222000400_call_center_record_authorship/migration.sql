BEGIN;

ALTER TABLE "customers" ADD COLUMN "created_by_id" TEXT;
ALTER TABLE "customer_files" ADD COLUMN "created_by_id" TEXT;

-- El alta se registra dentro de la transacción. La clave de registro se genera
-- en el servidor a partir del actor autenticado. Ante discrepancias, se conserva NULL.
WITH evidence AS (
  SELECT "target_id" AS customer_id, "actor_user_id" AS creator_id
  FROM "user_audit_logs"
  WHERE "target_type" = 'Customer' AND "action" = 'CUSTOMER_REGISTERED'
    AND "actor_user_id" IS NOT NULL
  UNION ALL
  SELECT c."id", u."id"
  FROM "customers" c
  JOIN "users" u ON u."id" = split_part(c."registrationKey", ':', 1)
  WHERE c."registrationKey" ~ '^[^:]+:[a-fA-F0-9-]{36}$'
), confirmed AS (
  SELECT customer_id, min(creator_id) AS creator_id
  FROM evidence
  GROUP BY customer_id
  HAVING count(DISTINCT creator_id) = 1
)
UPDATE "customers" c
SET "created_by_id" = confirmed.creator_id
FROM confirmed
WHERE c."id" = confirmed.customer_id;

-- Un expediente inicial queda identificado por su ID exacto en la auditoría.
UPDATE "customer_files" f
SET "created_by_id" = c."created_by_id"
FROM "customers" c
WHERE c."id" = f."customer_id" AND f."initialFor" = c."id"
  AND EXISTS (
    SELECT 1 FROM "user_audit_logs" a
    WHERE a."target_type" = 'Customer' AND a."action" = 'CUSTOMER_REGISTERED'
      AND a."target_id" = c."id" AND a."actor_user_id" = c."created_by_id"
      AND a."description" = 'Expediente inicial ' || f."id"
  );

CREATE INDEX "customers_branch_id_created_by_id_idx" ON "customers"("branch_id", "created_by_id");
CREATE INDEX "customer_files_branch_id_created_by_id_idx" ON "customer_files"("branch_id", "created_by_id");
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "customer_files" ADD CONSTRAINT "customer_files_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

COMMIT;
