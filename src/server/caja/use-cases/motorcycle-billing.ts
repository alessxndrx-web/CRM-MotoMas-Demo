import type { CashDocument } from "@prisma/client";
import type { FinancialTransactionContext } from "@/server/finance/transaction";
import { billableUnit } from "@/server/billing-requests/queries";
import { lockUnit } from "@/server/inventory/unit-lock";
import { recordMotorcycleMovement } from "@/server/inventory/service";

export async function recordMotorcycleInvoiceEgress(ctx: FinancialTransactionContext, document: CashDocument) {
  const request = await ctx.tx.motorcycleBillingRequest.findUnique({
    where: { cashDocumentId: document.id },
    include: { file: { select: { branchId: true, customerId: true, customer: { select: { branchId: true, archivedAt: true } } } } },
  });
  if (!request) return;
  const branchId = document.branchId;
  ctx.ensure(
    document.type === "FACTURA" && request.status === "DRAFT" && request.company === "MOTOMAS" &&
      request.branchId === branchId && request.file.branchId === branchId &&
      request.file.customer.branchId === branchId && !request.file.customer.archivedAt &&
      request.file.customerId === document.customerId,
    "La factura ya no coincide con la solicitud de la motocicleta.",
  );
  await lockUnit(ctx.tx, request.unitId);
  const unit = await ctx.tx.motorcycleUnit.findFirst({
    where: { ...billableUnit, id: request.unitId, company: "MOTOMAS", branchId },
  });
  if (!unit) return ctx.fail("La moto ya no está disponible. Revisa el inventario antes de emitir.");
  const lines = await ctx.tx.cashDocumentItem.findMany({
    where: { documentId: document.id },
    select: { description: true, quantity: true },
    take: 2,
  });
  ctx.ensure(
    lines.length === 1 && lines[0].quantity.equals(1) &&
      lines[0].description === `${unit.name} · VIN ${unit.chassisNumber}`,
    "La factura de esta solicitud debe conservar un solo ítem con el VIN de la moto.",
  );
  await ctx.tx.motorcycleUnit.update({
    where: { id: unit.id },
    data: { status: "SOLD", exitDate: document.issuedAt },
  });
  await recordMotorcycleMovement(ctx.tx, {
    motorcycleUnitId: unit.id,
    branchId,
    type: "VENTA",
    reason: "Salida de motocicleta al emitir factura de Caja",
    notes: document.documentNumber,
    createdByUserId: ctx.actor.userId,
    date: document.issuedAt,
  });
  const transitioned = await ctx.tx.motorcycleBillingRequest.updateMany({
    where: { id: request.id, status: "DRAFT" },
    data: { status: "ISSUED", processedAt: document.issuedAt },
  });
  ctx.ensure(transitioned.count === 1, "La solicitud cambió. Actualiza la pantalla de Caja.");
}

export async function markBillingCancelled(ctx: FinancialTransactionContext, documentId: string) {
  await ctx.tx.motorcycleBillingRequest.updateMany({
    where: { cashDocumentId: documentId, status: { in: ["DRAFT", "ISSUED"] } },
    data: { status: "CANCELLED", activeUnitId: null },
  });
}
