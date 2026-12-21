BEGIN;

ALTER TABLE "users" ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 0;

-- Keep older application instances and direct administrative writes compatible.
CREATE FUNCTION rotate_internal_session_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."role" IS DISTINCT FROM OLD."role"
     OR NEW."password_hash" IS DISTINCT FROM OLD."password_hash"
     OR NEW."is_active" IS DISTINCT FROM OLD."is_active" THEN
    NEW."session_version" := OLD."session_version" + 1;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_rotate_internal_session_version
BEFORE UPDATE OF "role", "password_hash", "is_active" ON "users"
FOR EACH ROW EXECUTE FUNCTION rotate_internal_session_version();

COMMIT;
