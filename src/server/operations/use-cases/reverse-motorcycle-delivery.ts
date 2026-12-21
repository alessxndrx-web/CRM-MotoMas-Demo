import { runReversalPipeline } from "@/server/finance/service";
import type { FinancialTransactionContext } from "@/server/finance/transaction";
import { addMovement } from "@/server/operations/use-cases/unit-movement";

export async function reverseMotorcycleDelivery(ctx: FinancialTransactionContext, saleId: string, reason: string) {
  const { tx, actor } = ctx;
  await tx.$queryRaw`SELECT id FROM sales WHERE id = ${saleId} FOR UPDATE`;
  const sale = await tx.sale.findUnique({ where: { id: saleId }, include: { motorcycleUnit: true } });
  if (!sale) return ctx.fail("No se encontró la venta.");
  const key = `MOTO_SALE:${saleId}`;
  const operation = await tx.operationalPosting.findUnique({
    where: { key }, include: { postingRecord: { include: { journalEntry: {
      include: { reversal: true, accountingDocument: { include: { receivableDocument: true } } },
    } } } },
  });
  const original = operation?.postingRecord?.journalEntry;
  if (operation?.status === "REVERSED" && original?.reversal) return { reversalEntryId: original.reversal.id };
  if (sale.status !== "ENTREGADA" || sale.motorcycleUnit.status !== "DELIVERED" ||
      sale.motorcycleUnit.branchId !== sale.branchId) {
    return ctx.fail("La unidad debe estar entregada en la sucursal de la venta. Confirma el retorno físico antes de continuar.");
  }
  const invoice = original?.accountingDocument;
  if (!operation?.postingRecord || operation.status !== "POSTED" || !invoice) {
    return ctx.fail("Esta entrega no tiene una factura automática propia. Concilia los documentos de Caja antes de corregirla.");
  }
  const debt = invoice.receivableDocument;
  if (debt) {
    await tx.$queryRaw`SELECT id FROM receivable_documents WHERE id = ${debt.id} FOR UPDATE`;
    if (await tx.receivableAllocation.count({ where: { receivableDocumentId: debt.id, status: "APLICADA" } })) {
      return ctx.fail("Revierte primero las aplicaciones de cobro de la factura.");
    }
  }
  const reversed = await runReversalPipeline(ctx, {
    postingRecordId: operation.postingRecord.id, reason,
  }, key);
  const costKey = `MOTO_SALE_COST:${saleId}`;
  const separateCost = await tx.operationalPosting.findUnique({ where: { key: costKey } });
  if (separateCost?.postingRecordId && separateCost.status === "POSTED") {
    await runReversalPipeline(ctx, { postingRecordId: separateCost.postingRecordId, reason }, costKey);
  }
  if (separateCost) await tx.operationalPosting.update({
    where: { key: costKey }, data: { status: "REVERSED", message: reason },
  });
  const now = new Date();
  if (debt) await tx.receivableDocument.update({ where: { id: debt.id }, data: {
    cancelledAt: now, cancelledByUserId: actor.userId, cancelReason: reason,
  } });
  await tx.accountingDocument.update({ where: { id: invoice.id }, data: {
    status: "ANULADO", cancelledAt: now, cancelledByUserId: actor.userId,
  } });
  await tx.operationalPosting.update({ where: { key }, data: { status: "REVERSED", message: reason } });
  await tx.sale.update({ where: { id: saleId }, data: { status: "COMPLETADA", deliveredAt: null } });
  await tx.motorcycleUnit.update({ where: { id: sale.motorcycleUnitId }, data: { status: "SOLD" } });
  await addMovement(tx, {
    unitId: sale.motorcycleUnitId, branchId: sale.branchId, type: "AJUSTE",
    reason: `Retorno de entrega ${sale.saleNumber}`, notes: reason, userId: actor.userId,
  });
  await tx.userAuditLog.create({ data: {
    actorUserId: actor.userId, action: "MOTORCYCLE_DELIVERY_REVERSED", targetType: "Sale", targetId: saleId, description: reason,
  } });
  return { reversalEntryId: reversed.reversalJournalEntryId };
}
