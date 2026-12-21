import { Prisma } from "@prisma/client";
import { autoPostingMode } from "@/server/finance/automation/mode";
import { recordOperationalPosting } from "@/server/finance/automation/service";
import type { PostingComponentValue, PostingJournalDraft } from "@/server/finance/posting/shared";
import { financialTransactionContext, type FinancialTransactionActor } from "@/server/finance/transaction";

type Detail = {
  receiptKey: string;
  itemId: string;
  quantity: string;
  before: string;
  number: string;
};

export function purchaseReturnDetails(input: unknown): Detail | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { receiptKey, itemId, quantity, before, number } = input as Record<string, unknown>;
  if (typeof receiptKey !== "string" || typeof itemId !== "string" || typeof quantity !== "string" ||
      typeof before !== "string" || typeof number !== "string") return null;
  return { receiptKey, itemId, quantity, before, number };
}

function receiptItems(details: Prisma.JsonValue) {
  if (!details || typeof details !== "object" || Array.isArray(details) || !Array.isArray(details.items)) return [];
  return details.items.flatMap((item) => item && typeof item === "object" && !Array.isArray(item) &&
    typeof item.itemId === "string" && typeof item.quantity === "string" &&
    typeof item.subtotal === "string" && typeof item.tax === "string" ? [{
      id: item.itemId, quantity: new Prisma.Decimal(item.quantity),
      subtotal: new Prisma.Decimal(item.subtotal), tax: new Prisma.Decimal(item.tax),
    }] : []);
}

export async function postPurchaseReturnAllocation(
  tx: Prisma.TransactionClient, actor: FinancialTransactionActor,
  source: { id: string; branchId: string; date: Date; detail: Detail }, retry = false,
) {
  const configured = autoPostingMode();
  const mode = configured === "off" ? retry ? "transition" : "deferred" : configured;
  const { detail } = source;
  const ctx = financialTransactionContext(tx, actor);
  const fact = {
    stage: "RECOGNITION", event: "POS_RECEPCION", sourceType: "POS_PURCHASE_RETURN",
    sourceId: source.id, branchId: source.branchId, documentDate: source.date, currency: "NIO",
    description: `Devolución de compra ${detail.number}`, sourceDetails: detail,
  } as const;
  const original = await tx.operationalPosting.findUnique({
    where: { key: detail.receiptKey }, include: { postingRecord: true },
  });
  const items = receiptItems(original?.sourceDetails ?? null);
  const index = items.findIndex(({ id }) => id === detail.itemId);
  const draft = original?.draft as PostingJournalDraft | null;
  if (index < 0 || original?.branchId !== source.branchId || !original.exchangeRate || !original.functionalCurrency ||
      !draft || (mode !== "preview" && original.postingRecord?.status !== "CONTABILIZADO")) {
    return recordOperationalPosting(ctx, mode, {
      ...fact, blockedReason: "La devolución requiere una recepción contabilizada con costo histórico por línea.",
    });
  }
  const item = items[index];
  const rate = original.exchangeRate;
  const remaining = new Prisma.Decimal(detail.before);
  const quantity = new Prisma.Decimal(detail.quantity);
  ctx.ensure(remaining.gte(0) && quantity.gt(0) && remaining.plus(quantity).lte(item.quantity),
    "La devolución excede el lote de recepción.");
  const prorated = (field: "subtotal" | "tax", component: PostingComponentValue) => {
    const debit = draft.lines.find((line) => line.component === component && line.debit > 0)?.debit ?? 0;
    const totalOrigin = items.reduce((total, row) => total.plus(row[field]), new Prisma.Decimal(0));
    if (totalOrigin.isZero()) return new Prisma.Decimal(0);
    const prefix = items.slice(0, index).reduce((total, row) => total.plus(row[field]), new Prisma.Decimal(0));
    const functional = new Prisma.Decimal(debit);
    const line = functional.times(prefix.plus(item[field])).div(totalOrigin).toDecimalPlaces(2)
      .minus(functional.times(prefix).div(totalOrigin).toDecimalPlaces(2));
    return line.times(remaining.plus(quantity)).div(item.quantity).toDecimalPlaces(2)
      .minus(line.times(remaining).div(item.quantity).toDecimalPlaces(2));
  };
  const subtotal = prorated("subtotal", "SUBTOTAL");
  const tax = prorated("tax", "IMPUESTO");
  const total = subtotal.plus(tax);
  const reverseAccounts = (component: PostingComponentValue) => {
    const debit = draft.lines.find((line) => line.component === component && line.credit > 0);
    const credit = draft.lines.find((line) => line.component === component && line.debit > 0);
    return debit && credit ? { debitAccountId: debit.accountId, debitAccountCode: debit.accountCode,
      creditAccountId: credit.accountId, creditAccountCode: credit.accountCode, setCode: detail.receiptKey, setVersion: 1 } : null;
  };
  return recordOperationalPosting(ctx, mode, {
    ...fact, functionalCurrency: original.functionalCurrency, exchangeRate: rate, functionalTotal: total,
    amounts: { SUBTOTAL: subtotal.toFixed(2), IMPUESTO: tax.toFixed(2) },
  }, { resolver: async ({ component }) => reverseAccounts(component) });
}

export async function accountForPurchaseReturn(tx: Prisma.TransactionClient, actor: FinancialTransactionActor, input: {
  eventId: string; branchId: string; orderId: string; number: string; itemId: string;
  quantity: Prisma.Decimal; returnedBefore: Prisma.Decimal; date: Date;
}) {
  const receiptEvents = await tx.posPurchaseOrderEvent.findMany({
    where: { orderId: input.orderId, type: { in: ["RECEPCION_TOTAL", "RECEPCION_PARCIAL"] } },
    select: { id: true },
  });
  const receipts = await tx.operationalPosting.findMany({
    where: { key: { in: receiptEvents.map(({ id }) => `POS_RECEIPT:${id}`) } },
    orderBy: [{ documentDate: "asc" }, { key: "asc" }],
  });
  if (!receipts.length && autoPostingMode() === "off") return;
  const persisted = await tx.posPurchaseOrderItem.findUniqueOrThrow({
    where: { id: input.itemId }, select: { receivedQuantity: true },
  });
  const lots = receipts.flatMap((receipt) => receiptItems(receipt.sourceDetails)
    .filter(({ id }) => id === input.itemId).map((item) => ({ ...item, key: receipt.key })));
  const covered = lots.reduce((sum, lot) => sum.plus(lot.quantity), new Prisma.Decimal(0));
  if (!covered.equals(persisted.receivedQuantity)) {
    return postPurchaseReturnAllocation(tx, actor, {
      id: input.eventId, branchId: input.branchId, date: input.date,
      detail: { receiptKey: "", itemId: input.itemId, before: input.returnedBefore.toFixed(3),
        quantity: input.quantity.toFixed(3), number: input.number },
    });
  }
  let before = input.returnedBefore;
  let pending = input.quantity;
  for (const lot of lots) {
    if (before.gte(lot.quantity)) {
      before = before.minus(lot.quantity);
      continue;
    }
    const quantity = Prisma.Decimal.min(pending, lot.quantity.minus(before));
    await postPurchaseReturnAllocation(tx, actor, {
      id: `${input.eventId}-${lot.key.slice("POS_RECEIPT:".length)}`, branchId: input.branchId, date: input.date,
      detail: { receiptKey: lot.key, itemId: input.itemId, before: before.toFixed(3), quantity: quantity.toFixed(3), number: input.number },
    });
    pending = pending.minus(quantity);
    if (pending.isZero()) break;
    before = new Prisma.Decimal(0);
  }
}
