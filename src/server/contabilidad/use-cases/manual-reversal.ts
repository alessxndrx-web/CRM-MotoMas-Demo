import type { JournalEntry, Prisma } from "@prisma/client";

import type { CreateJournalEntryData } from "@/server/finance/posting/repository";
import { createPostedJournalEntry } from "@/server/finance/service";

export function writeManualReversal(
  tx: Prisma.TransactionClient,
  input: {
    original: JournalEntry;
    entryNumber: string;
    entryDate: Date;
    actorUserId: string;
    lines: CreateJournalEntryData["lines"];
  },
) {
  const { original } = input;
  return createPostedJournalEntry(tx, {
    branchId: original.branchId,
    accountingDocumentId: original.accountingDocumentId,
    reversalOfId: original.id,
    createdByUserId: input.actorUserId,
    entryNumber: input.entryNumber,
    entryDate: input.entryDate,
    source: original.source,
    fiscal: {
      invoiceNumber: original.invoiceNumber,
      customerCode: original.customerCode,
      supplier: original.supplier,
      taxId: original.taxId,
      taxBase: original.taxBase,
    },
    notes: `Reversión del asiento ${original.entryNumber}.`,
    postedAt: new Date(),
    lines: input.lines,
  });
}
