BEGIN;

CREATE TABLE "login_attempt_buckets" (
    "key" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "blocked" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "login_attempt_buckets_pkey" PRIMARY KEY ("key")
);

CREATE INDEX "login_attempt_buckets_expires_at_idx" ON "login_attempt_buckets"("expires_at");

-- A rejected login has no authenticated actor. Existing audit foreign keys remain valid.
ALTER TABLE "user_audit_logs" ALTER COLUMN "actor_user_id" DROP NOT NULL;
ALTER TABLE "user_audit_logs" ADD CONSTRAINT "user_audit_logs_requires_actor"
    CHECK ("actor_user_id" IS NOT NULL OR "action" = 'AUTH_LOGIN_THROTTLED') NOT VALID;

COMMIT;
