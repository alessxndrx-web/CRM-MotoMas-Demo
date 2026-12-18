-- AlterTable
ALTER TABLE "whatsapp_messages" ADD COLUMN     "mediaId" TEXT,
ADD COLUMN     "mediaType" TEXT;

-- CreateTable
CREATE TABLE "MessagingLine" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "branchId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessagingLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PendingMessageStatus" (
    "businessNumberId" TEXT NOT NULL,
    "waMessageId" TEXT NOT NULL,
    "status" "WhatsAppMessageStatus" NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingMessageStatus_pkey" PRIMARY KEY ("businessNumberId","waMessageId","status")
);

-- CreateIndex
CREATE INDEX "MessagingLine_branchId_enabled_idx" ON "MessagingLine"("branchId", "enabled");

-- CreateIndex
CREATE INDEX "PendingMessageStatus_receivedAt_idx" ON "PendingMessageStatus"("receivedAt");

-- CreateIndex
CREATE INDEX "whatsapp_messages_businessNumberId_phone_created_at_idx" ON "whatsapp_messages"("businessNumberId", "phone", "created_at");

-- CreateIndex
CREATE INDEX "whatsapp_messages_businessNumberId_customer_id_created_at_idx" ON "whatsapp_messages"("businessNumberId", "customer_id", "created_at");

-- AddForeignKey
ALTER TABLE "MessagingLine" ADD CONSTRAINT "MessagingLine_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
