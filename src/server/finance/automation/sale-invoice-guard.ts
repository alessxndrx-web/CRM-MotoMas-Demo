import { autoPostingMode } from "@/server/finance/automation/mode";
import type { FinancialTransactionContext } from "@/server/finance/transaction";

export async function assertMotorcycleInvoiceAvailable(ctx: FinancialTransactionContext, source: {
  saleId: string | null;
  type: string;
}) {
  if (!source.saleId || source.type !== "FACTURA") return;
  await ctx.tx.$queryRaw`SELECT id FROM sales WHERE id = ${source.saleId} FOR UPDATE`;
  const operational = await ctx.tx.operationalPosting.findUnique({ where: { key: `MOTO_SALE:${source.saleId}` }, include: {
    postingRecord: { select: { status: true, journalEntry: { select: { entryNumber: true } } } },
  } });
  if (operational?.postingRecord?.status === "CONTABILIZADO") {
    ctx.fail(`Esta venta ya se reconoció en ${operational.postingRecord.journalEntry.entryNumber}. Usa su documento original para registrar el cobro.`);
  }
  const mode = autoPostingMode();
  if (mode === "strict" || mode === "transition") {
    const terms = await ctx.tx.motorcycleSaleFinance.findUnique({ where: { saleId: source.saleId }, select: { saleId: true } });
    if (terms) ctx.fail("La venta tiene condiciones financieras confirmadas. Revisa la contabilización de su entrega y su cuenta por cobrar antes de emitir otra factura.");
  }
}
