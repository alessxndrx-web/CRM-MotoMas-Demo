import type { Prisma } from "@prisma/client";

export { commercialUnitFree, liveTransfer, lockUnit, transferable } from "@/server/inventory/unit-lock";

export type MotorcycleMovementInput = Pick<Prisma.InventoryMovementUncheckedCreateInput,
  "motorcycleUnitId" | "branchId" | "type" | "reason" | "notes" | "createdByUserId" | "date"
>;

/** The caller owns the transaction that changes the motorcycle and its history. */
export async function recordMotorcycleMovement(tx: Prisma.TransactionClient, movement: MotorcycleMovementInput) {
  await tx.inventoryMovement.create({ data: movement });
}
