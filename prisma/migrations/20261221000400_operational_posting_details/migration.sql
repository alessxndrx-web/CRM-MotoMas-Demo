ALTER TABLE "operational_postings"
  ADD COLUMN "source_details" JSONB,
  ADD COLUMN "functional_currency" TEXT;
