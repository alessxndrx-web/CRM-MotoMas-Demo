import { autoPostingMode } from "@/server/finance/automation/mode";
import type { FinancialTransactionContext } from "@/server/finance/transaction";

type SaleSource = { saleId: string | null; reservationId?: string | null };

async function lockRelatedSale(ctx: FinancialTransactionContext, source: SaleSource) {
  const saleId = source.saleId ?? (source.reservationId ? (await ctx.tx.sale.findUnique({
    where: { reservationId: source.reservationId }, select: { id: true },
  }))?.id : null);
  if (saleId) await ctx.tx.$queryRaw`SELECT id FROM sales WHERE id = ${saleId} FOR UPDATE`;
  return saleId;
}

export async function assertMotorcycleInvoiceAvailable(ctx: FinancialTransactionContext, source: {
  type: string;
} & SaleSource) {
  if (source.type !== "FACTURA") return;
  const saleId = await lockRelatedSale(ctx, source);
  if (!saleId) return;
  const operational = await ctx.tx.operationalPosting.findUnique({ where: { key: `MOTO_SALE:${saleId}` }, include: {
    postingRecord: { select: { status: true, journalEntry: { select: { entryNumber: true } } } },
  } });
  if (operational?.postingRecord?.status === "CONTABILIZADO") {
    ctx.fail(`Esta venta ya se reconoció en ${operational.postingRecord.journalEntry.entryNumber}. Usa su documento original para registrar el cobro.`);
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
