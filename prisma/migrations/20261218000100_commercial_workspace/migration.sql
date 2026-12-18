-- AlterTable
ALTER TABLE "users" ADD COLUMN     "department" TEXT;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "address" TEXT,
ADD COLUMN     "deskClosed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "deskOwnerId" TEXT,
ADD COLUMN     "deskPriority" "ActivityPriority" NOT NULL DEFAULT 'MEDIA',
ADD COLUMN     "deskVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "foreignId" TEXT,
ADD COLUMN     "registrationKey" TEXT;

-- AlterTable
ALTER TABLE "customer_files" ADD COLUMN     "commercialEditorId" TEXT,
ADD COLUMN     "commercialStage" TEXT NOT NULL DEFAULT 'Nuevo',
ADD COLUMN     "financeNote" TEXT,
ADD COLUMN     "financeStatus" TEXT,
ADD COLUMN     "initialFor" TEXT,
ADD COLUMN     "lender" TEXT;

-- AlterTable
ALTER TABLE "whatsapp_messages" ADD COLUMN     "businessNumberId" TEXT,
ADD COLUMN     "origin" TEXT,
ADD COLUMN     "senderId" TEXT;

-- CreateTable
CREATE TABLE "DeskReview" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeskReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_CommercialBranches" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_CommercialBranches_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "DeskReview_customerId_createdAt_idx" ON "DeskReview"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "_CommercialBranches_B_index" ON "_CommercialBranches"("B");

-- CreateIndex
CREATE UNIQUE INDEX "customers_registrationKey_key" ON "customers"("registrationKey");

-- CreateIndex
CREATE UNIQUE INDEX "customers_foreignId_key" ON "customers"("foreignId");

-- CreateIndex
CREATE UNIQUE INDEX "customer_files_initialFor_key" ON "customer_files"("initialFor");

-- CreateIndex
CREATE INDEX "whatsapp_messages_customer_id_created_at_idx" ON "whatsapp_messages"("customer_id", "created_at");

-- AddForeignKey
ALTER TABLE "DeskReview" ADD CONSTRAINT "DeskReview_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CommercialBranches" ADD CONSTRAINT "_CommercialBranches_A_fkey" FOREIGN KEY ("A") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_CommercialBranches" ADD CONSTRAINT "_CommercialBranches_B_fkey" FOREIGN KEY ("B") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
