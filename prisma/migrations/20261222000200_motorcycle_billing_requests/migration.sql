CREATE TYPE "MotorcycleBillingStatus" AS ENUM ('PENDING', 'DRAFT', 'ISSUED', 'PROVISIONAL', 'CANCELLED');

CREATE TABLE "motorcycle_billing_requests" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "file_id" TEXT NOT NULL,
    "unit_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "active_unit_id" TEXT,
    "company" "MotorcycleCompany" NOT NULL,
    "requested_by_id" TEXT NOT NULL,
    "gifts" TEXT[] NOT NULL,
    "notes" TEXT,
    "status" "MotorcycleBillingStatus" NOT NULL DEFAULT 'PENDING',
    "cash_document_id" TEXT,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "motorcycle_billing_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "motorcycle_billing_requests_reference_key" ON "motorcycle_billing_requests"("reference");
CREATE UNIQUE INDEX "motorcycle_billing_requests_active_unit_id_key" ON "motorcycle_billing_requests"("active_unit_id");
CREATE UNIQUE INDEX "motorcycle_billing_requests_cash_document_id_key" ON "motorcycle_billing_requests"("cash_document_id");
CREATE INDEX "motorcycle_billing_requests_status_created_at_idx" ON "motorcycle_billing_requests"("status", "created_at");
CREATE INDEX "motorcycle_billing_requests_file_id_created_at_idx" ON "motorcycle_billing_requests"("file_id", "created_at");

ALTER TABLE "motorcycle_billing_requests"
    ADD CONSTRAINT "motorcycle_billing_requests_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "customer_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "motorcycle_billing_requests_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "motorcycle_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "motorcycle_billing_requests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "motorcycle_billing_requests_cash_document_id_fkey" FOREIGN KEY ("cash_document_id") REFERENCES "cash_documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
