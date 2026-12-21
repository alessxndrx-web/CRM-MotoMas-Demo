import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

type Db = Pick<Prisma.TransactionClient, "posSale" | "posSaleReturn">;
type SaleReplay = {
  branchId: string;
  operatorId: string;
  warehouseId: string;
  customerId: string | null;
  notes: string | null;
  lines: { productId: string; quantity: number; unitPrice: number; discount: number; tax: number }[];
  payments: { method: string; amount: number; reference: string | null }[];
};

function sameRows(left: string[], right: string[]) {
  return left.length === right.length && left.sort().every((value, index) => value === right[index]);
}

export const replayConflict = "La clave de reintento no corresponde a esta operación.";

export const isPurchaseRequestId = (value: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export function purchaseFingerprint(scope: readonly (string | null)[], lines: readonly { itemId: string; quantity: number }[]) {
  const sortedLines = [...lines].sort((a, b) => a.itemId.localeCompare(b.itemId));
  return createHash("sha256").update(JSON.stringify([scope, sortedLines])).digest("hex");
}

export async function findSaleReplay(db: Db, key: string, expected: SaleReplay) {
  const row = await db.posSale.findUnique({
    where: { idempotencyKey: key },
    include: { items: { orderBy: { position: "asc" } }, payments: true },
  });
  if (!row) return null;
  const matches = row.branchId === expected.branchId && row.operatorId === expected.operatorId &&
    row.warehouseId === expected.warehouseId && row.customerId === expected.customerId && row.notes === expected.notes &&
    row.items.length === expected.lines.length && row.items.every((item, index) => {
      const line = expected.lines[index];
      return item.productId === line.productId && item.quantity.equals(line.quantity) &&
        item.unitPrice.equals(line.unitPrice) && item.discount.equals(line.discount) && item.tax.equals(line.tax);
    }) && sameRows(
      row.payments.map((payment) => JSON.stringify([payment.method, payment.amount.toFixed(2), payment.reference])),
      expected.payments.map((payment) => JSON.stringify([payment.method, payment.amount.toFixed(2), payment.reference])),
    );
  return matches ? { id: row.id, saleNumber: row.saleNumber } : false;
}

export async function findReturnReplay(db: Db, key: string, expected: {
  branchId: string; operatorId: string; saleId: string; warehouseId: string; reason: string;
  lines: { saleItemId: string; quantity: number }[];
}) {
  const row = await db.posSaleReturn.findUnique({ where: { idempotencyKey: key }, include: { items: true } });
  if (!row) return null;
  const matches = row.branchId === expected.branchId && row.operatorId === expected.operatorId &&
    row.saleId === expected.saleId && row.warehouseId === expected.warehouseId && row.reason === expected.reason &&
    sameRows(
      row.items.map((item) => JSON.stringify([item.saleItemId, item.quantity.toFixed(3)])),
      expected.lines.map((line) => JSON.stringify([line.saleItemId, line.quantity.toFixed(3)])),
    );
  return matches ? { returnId: row.id, returnNumber: row.returnNumber, cashRefunded: row.cashRefunded.toNumber() } : false;
}
