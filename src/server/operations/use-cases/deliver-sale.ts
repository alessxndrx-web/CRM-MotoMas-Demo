import type { Prisma, Sale } from "@prisma/client";

import { addMovement } from "@/server/operations/use-cases/unit-movement";

export async function deliverSaleInTransaction(
  tx: Prisma.TransactionClient,
  sale: Pick<Sale, "id" | "saleNumber" | "motorcycleUnitId" | "branchId" | "sellerId">,
  actorUserId: string,
): Promise<boolean> {
  const updated = await tx.sale.updateMany({
    where: { id: sale.id, status: "COMPLETADA", branchId: sale.branchId, sellerId: sale.sellerId },
    data: { status: "ENTREGADA", deliveredAt: new Date() },
  });
  if (!updated.count) return false;

  await tx.motorcycleUnit.update({
    where: { id: sale.motorcycleUnitId },
    data: { status: "DELIVERED" },
  });
  await addMovement(tx, {
    unitId: sale.motorcycleUnitId,
    branchId: sale.branchId,
    type: "ENTREGA",
    reason: `Entrega ${sale.saleNumber}`,
    notes: null,
    userId: actorUserId,
  });
  return true;
}
