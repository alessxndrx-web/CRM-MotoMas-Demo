ALTER TABLE "MessagingLine" ADD COLUMN "intakeSellerId" TEXT;

CREATE INDEX "MessagingLine_intakeSellerId_idx" ON "MessagingLine"("intakeSellerId");

ALTER TABLE "MessagingLine" ADD CONSTRAINT "MessagingLine_intakeSellerId_fkey"
  FOREIGN KEY ("intakeSellerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
