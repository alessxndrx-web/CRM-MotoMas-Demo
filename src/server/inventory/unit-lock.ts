import type { Prisma } from "@prisma/client";

// All competing operations acquire the same row first and re-read after waiting.
export async function lockUnit(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM motorcycle_units WHERE id = ${id} FOR UPDATE`;
}
export async function commercialUnitFree(
  tx: Prisma.TransactionClient,
  unit: { id: string; branchId: string; status: string },
  allowProvisionalEgress = false,
) {
  await lockUnit(tx, unit.id);
  const current = await tx.motorcycleUnit.findUnique({
    where: { id: unit.id },
  });
  if (
    !current ||
    current.branchId !== unit.branchId ||
    current.status !== unit.status ||
    current.exitDate ||
    current.status === "IN_TRANSFER"
  )
    return false;
  const [transfer, billing] = await Promise.all([
    tx.transferOrder.findFirst({
      where: { motorcycleUnitId: unit.id, status: { in: ["APROBADO", "EN_TRANSITO"] } },
      select: { id: true },
    }),
    tx.motorcycleBillingRequest.findFirst({
      where: {
        activeUnitId: unit.id,
        status: { in: allowProvisionalEgress ? ["PENDING", "DRAFT"] : ["PENDING", "DRAFT", "PROVISIONAL"] },
      },
      select: { id: true },
    }),
  ]);
  return !transfer && !billing;
}

export const uncommittedMotorcycle = {
  status: "AVAILABLE",
  exitDate: null,
  branch: { isActive: true },
  sales: { none: {} },
  reservations: { none: { status: { in: ["PENDIENTE_PAGO", "ACTIVA"] } } },
} satisfies Prisma.MotorcycleUnitWhereInput;

export const transferable = {
  ...uncommittedMotorcycle,
  billingRequests: { none: { activeUnitId: { not: null }, status: { in: ["PENDING", "DRAFT", "PROVISIONAL"] } } },
} satisfies Prisma.MotorcycleUnitWhereInput;
export const liveTransfer = {
  status: { in: ["PENDIENTE", "APROBADO", "EN_TRANSITO"] },
} satisfies Prisma.TransferOrderWhereInput;
