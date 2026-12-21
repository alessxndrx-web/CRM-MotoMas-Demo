import type { Prisma } from "@prisma/client";

import { recordMotorcycleMovement, type MotorcycleMovementInput } from "@/server/inventory/service";

export async function addMovement(tx: Prisma.TransactionClient, input: {
  unitId: string;
  branchId: string;
  type: MotorcycleMovementInput["type"];
  reason: string;
  notes: string | null;
  userId: string;
}) {
  await recordMotorcycleMovement(tx, {
    motorcycleUnitId: input.unitId,
    branchId: input.branchId,
    type: input.type,
    reason: input.reason,
    notes: input.notes,
    createdByUserId: input.userId,
    date: new Date(),
  });
}
