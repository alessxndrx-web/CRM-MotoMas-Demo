import { autoPostingMode } from "@/server/finance/automation/mode";
import type { FinancialTransactionContext } from "@/server/finance/transaction";

type SaleSource = { saleId: string | null; reservationId?: string | null; cashDocumentId?: string | null };

async function lockRelatedSale(ctx: FinancialTransactionContext, source: SaleSource) {
  const cash = source.cashDocumentId ? await ctx.tx.cashDocument.findUnique({
    where: { id: source.cashDocumentId }, select: { saleId: true, reservationId: true },
  }) : null;
  const ids = new Set([source.saleId, cash?.saleId].filter((id): id is string => Boolean(id)));
  for (const reservationId of new Set([source.reservationId, cash?.reservationId])) {
    if (!reservationId) continue;
    const sale = await ctx.tx.sale.findUnique({ where: { reservationId }, select: { id: true } });
    if (sale) ids.add(sale.id);
  }
  if (ids.size > 1) ctx.fail("Las referencias del documento corresponden a ventas distintas.");
  const [saleId] = ids;
  if (saleId) await ctx.tx.$queryRaw`SELECT id FROM sales WHERE id = ${saleId} FOR UPDATE`;
  return saleId;
}

export async function assertMotoMasInvoiceSource(ctx: FinancialTransactionContext, source: SaleSource) {
  if (!source.saleId && !source.reservationId) return;
  const unit = await ctx.tx.motorcycleUnit.findFirst({
    where: {
      company: "GM_MOTOS",
      OR: [
        ...(source.saleId ? [{ sales: { some: { id: source.saleId } } }] : []),
        ...(source.reservationId ? [{ reservations: { some: { id: source.reservationId } } }] : []),
      ],
    },
    select: { id: true },
  });
  ctx.ensure(!unit, "Las motos de GM Motos se tramitan con una constancia provisional desde su expediente.");
}

export async function assertMotorcycleInvoiceAvailable(ctx: FinancialTransactionContext, source: {
  id: string;
  type: string;
} & SaleSource, origin: "caja" | "accounting") {
  if (source.type !== "FACTURA") return;
  if (origin === "caja") await assertMotoMasInvoiceSource(ctx, source);
  const saleId = await lockRelatedSale(ctx, source);
  if (!saleId) return;
  const operational = await ctx.tx.operationalPosting.findUnique({ where: { key: `MOTO_SALE:${saleId}` }, include: {
    postingRecord: { select: { status: true, journalEntry: { select: { entryNumber: true } } } },
  } });
  if (operational?.postingRecord?.status === "CONTABILIZADO") {
    ctx.fail(`Esta venta ya se reconoció en ${operational.postingRecord.journalEntry.entryNumber}. Usa su documento original para registrar el cobro.`);
  }
  const sale = await ctx.tx.sale.findUniqueOrThrow({ where: { id: saleId }, select: { reservationId: true } });
  const references = [{ saleId }, ...(sale.reservationId ? [{ reservationId: sale.reservationId }] : [])];
  const invoices = await ctx.tx.cashDocument.findMany({
    where: { OR: references, type: "FACTURA", status: "EMITIDO",
      ...(origin === "caja" ? { id: { not: source.id } } : {}) },
    select: { id: true, documentNumber: true },
  });
  const existing = await ctx.tx.accountingDocument.findFirst({
    where: {
      OR: [...references, { cashDocumentId: { in: invoices.map(({ id }) => id) } }],
      type: "FACTURA", status: { in: ["CONTABILIZADO", "CONCILIADO"] },
      ...(origin === "accounting" ? { id: { not: source.id } } : {}),
    },
    select: { documentNumber: true },
  });
  if (invoices[0] || existing) {
    ctx.fail(`La venta ya tiene la factura ${existing?.documentNumber ?? invoices[0].documentNumber}. Continúa desde ese documento.`);
  }
  const mode = autoPostingMode();
  if (mode === "strict" || mode === "transition") {
    const terms = await ctx.tx.motorcycleSaleFinance.findUnique({ where: { saleId }, select: { saleId: true } });
    if (terms) ctx.fail("La venta tiene condiciones financieras confirmadas. Revisa la contabilización de su entrega y su cuenta por cobrar antes de emitir otra factura.");
  }
}

export async function assertMotorcycleAdvanceAvailable(ctx: FinancialTransactionContext, source: SaleSource & { id: string }) {
  const saleId = await lockRelatedSale(ctx, source);
  if (!saleId) return;
  const applied = await ctx.tx.operationalPosting.findFirst({
    where: {
      key: `MOTO_SALE:${saleId}`, postingRecord: { status: "CONTABILIZADO" },
      sourceDetails: { path: ["advances"], array_contains: [source.id] },
    },
    select: { key: true },
  });
  ctx.ensure(!applied, "El recibo ya está aplicado como anticipo. Revisa la factura de la venta antes de modificar ese cobro.");
}
