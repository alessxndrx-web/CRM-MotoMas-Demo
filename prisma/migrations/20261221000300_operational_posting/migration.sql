-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AccountingEventType" ADD VALUE 'VENTA_MOTO_ENTREGA';
ALTER TYPE "AccountingEventType" ADD VALUE 'POS_VENTA';
ALTER TYPE "AccountingEventType" ADD VALUE 'POS_DEVOLUCION';
ALTER TYPE "AccountingEventType" ADD VALUE 'POS_RECEPCION';
ALTER TYPE "AccountingEventType" ADD VALUE 'POS_CIERRE';

-- AlterEnum
ALTER TYPE "AccountingEventComponent" ADD VALUE 'COSTO_VENTA';

-- AlterTable
ALTER TABLE "motorcycle_units" ADD COLUMN     "acquisition_cost" DECIMAL(12,2),
ADD COLUMN     "acquisition_currency" TEXT;

-- CreateTable
CREATE TABLE "motorcycle_sale_finance" (
    "sale_id" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,
    "tax" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "tax_rule_id" TEXT,
    "tax_rate" DECIMAL(8,4),
    "payer_third_party_id" TEXT,
    "payer_name" TEXT NOT NULL,
    "due_date" DATE,
    "functional_currency" TEXT,
    "exchange_rate" DECIMAL(18,6),
    "exchange_evidence" TEXT,
    "functional_total" DECIMAL(12,2),
    "confirmed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "motorcycle_sale_finance_pkey" PRIMARY KEY ("sale_id")
);

-- CreateTable
CREATE TABLE "operational_postings" (
    "key" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "document_date" TIMESTAMP(3) NOT NULL,
    "draft" JSONB,
    "currency" TEXT,
    "exchange_rate" DECIMAL(18,6),
    "functional_total" DECIMAL(12,2),
    "message" TEXT,
    "posting_record_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "operational_postings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "operational_postings_posting_record_id_key" ON "operational_postings"("posting_record_id");

-- CreateIndex
CREATE INDEX "operational_postings_branch_id_status_created_at_idx" ON "operational_postings"("branch_id", "status", "created_at");

-- AddForeignKey
ALTER TABLE "motorcycle_sale_finance" ADD CONSTRAINT "motorcycle_sale_finance_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motorcycle_sale_finance" ADD CONSTRAINT "motorcycle_sale_finance_tax_rule_id_fkey" FOREIGN KEY ("tax_rule_id") REFERENCES "crm_tax_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motorcycle_sale_finance" ADD CONSTRAINT "motorcycle_sale_finance_payer_third_party_id_fkey" FOREIGN KEY ("payer_third_party_id") REFERENCES "third_parties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_postings" ADD CONSTRAINT "operational_postings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_postings" ADD CONSTRAINT "operational_postings_posting_record_id_fkey" FOREIGN KEY ("posting_record_id") REFERENCES "posting_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

