import type { Prisma } from "@prisma/client";

export { commercialUnitFree, liveTransfer, lockUnit, transferable } from "@/server/inventory/unit-lock";

export type MotorcycleMovementInput = Pick<Prisma.InventoryMovementUncheckedCreateInput,
  "motorcycleUnitId" | "branchId" | "type" | "reason" | "notes" | "createdByUserId" | "date" | "previousInventoryCompany"
>;

/** The caller owns the transaction that changes the motorcycle and its history. */
export async function recordMotorcycleMovement(tx: Prisma.TransactionClient, movement: MotorcycleMovementInput) {
  const unit = await tx.motorcycleUnit.findUniqueOrThrow({
    where: { id: movement.motorcycleUnitId },
    select: { company: true, inventoryCompany: true },
  });
  await tx.inventoryMovement.create({ data: { ...movement, ...unit } });
}
