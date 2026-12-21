import { Prisma } from "@prisma/client";

import { inFunctionalCurrency } from "@/server/finance/accounting-values";
import { autoPostingMode } from "@/server/finance/automation/mode";
import { recordOperationalPosting, type OperationalFact } from "@/server/finance/automation/service";
import { FinancialRuleError } from "@/server/finance/errors";
import { officialCurrencyConversion } from "@/server/finance/official-exchange";
import type { PostingJournalDraft } from "@/server/finance/posting/shared";
import { financialTransactionContext, type FinancialTransactionActor } from "@/server/finance/transaction";
import { isSupportedCurrency } from "@/shared/operating-currencies";

const zero = () => new Prisma.Decimal(0);
type PosEntry = Omit<OperationalFact, "stage" | "currency" | "amounts">;

async function postPosEntry(
  tx: Prisma.TransactionClient,
  actor: FinancialTransactionActor,
  mode: Exclude<ReturnType<typeof autoPostingMode>, "off"> | "deferred",
  fact: PosEntry,
  amount: Prisma.Decimal,
  amounts: (convert: (amount: Prisma.Decimal) => Prisma.Decimal, functionalTotal: Prisma.Decimal) => NonNullable<OperationalFact["amounts"]>,
  validateDraft?: (preview: { draft: PostingJournalDraft }) => Promise<void>,
  fixedRate?: { currency: string; rate: Prisma.Decimal; priorTotal?: Prisma.Decimal },
) {
  const ctx = financialTransactionContext(tx, actor);
  const origin = { ...fact, stage: "RECOGNITION" as const, currency: "NIO" };
  if (fact.blockedReason || amount.isZero()) return recordOperationalPosting(ctx, mode, origin);
  const policy = await tx.crmFinancePolicy.findUnique({ where: { id: "main" } });
  const functionalCurrency = fixedRate?.currency ?? policy?.functionalCurrency;
  if (!functionalCurrency || !isSupportedCurrency(functionalCurrency)) {
    return recordOperationalPosting(ctx, mode, { ...origin, blockedReason: "Configura la moneda funcional del libro." });
  }
  const rate = fixedRate?.rate ?? officialCurrencyConversion(amount, "NIO", functionalCurrency, fact.documentDate)?.exchangeRate;
  if (!rate) return recordOperationalPosting(ctx, mode, { ...origin, blockedReason: "Falta el tipo de cambio oficial del día." });
  const convert = (value: Prisma.Decimal) => inFunctionalCurrency(value, rate);
  const priorTotal = fixedRate?.priorTotal ?? zero();
  const functionalTotal = convert(priorTotal.plus(amount)).minus(convert(priorTotal));
  if (functionalTotal.lte(0) || functionalTotal.gt("9999999999.99")) {
    return recordOperationalPosting(ctx, mode, { ...origin, blockedReason: "Importe fuera de rango en moneda funcional." });
  }
  return recordOperationalPosting(ctx, mode, {
    ...origin, functionalCurrency, exchangeRate: rate, functionalTotal, amounts: amounts(convert, functionalTotal),
  }, { validateDraft });
}

const payments = ["EFECTIVO", "TRANSFERENCIA", "CHEQUE", "TARJETA"] as const;

export async function accountForPosSale(tx: Prisma.TransactionClient, actor: FinancialTransactionActor, saleId: string) {
  const mode = autoPostingMode();
  if (mode === "off") return;
  const sale = await tx.posSale.findUniqueOrThrow({ where: { id: saleId }, include: { payments: true } });
  const paid = sale.payments.reduce((sum, payment) => sum.plus(payment.amount), zero());
  const fact: PosEntry = {
    event: "POS_VENTA", sourceType: "POS_SALE", sourceId: sale.id, branchId: sale.branchId,
    documentDate: sale.completedAt ?? sale.createdAt, description: `Venta POS ${sale.saleNumber}`,
    ...(paid.equals(sale.total) ? {} : { blockedReason: "El importe cobrado no coincide con la venta de mostrador." }),
  };
  return postPosEntry(tx, actor, mode, fact, sale.total, (convert) => {
    const net = convert(sale.total.minus(sale.tax));
    const amounts: NonNullable<OperationalFact["amounts"]> = {
      SUBTOTAL: net.toFixed(2), IMPUESTO: convert(sale.total).minus(net).toFixed(2),
    };
    let accumulated = zero();
    for (const method of payments) {
      const next = accumulated.plus(sale.payments.filter((payment) => payment.method === method)
        .reduce((sum, payment) => sum.plus(payment.amount), zero()));
      amounts[`PAGO_${method}`] = convert(next).minus(convert(accumulated)).toFixed(2);
      accumulated = next;
    }
    return amounts;
  }, async ({ draft }) => {
    const clearing = draft.lines.find((line) => (line.component === "SUBTOTAL" || line.component === "IMPUESTO") && line.debit > 0)?.accountId;
    if (!clearing || draft.lines.some((line) => (
      ((line.component === "SUBTOTAL" || line.component === "IMPUESTO") && line.debit > 0 ||
        line.component.startsWith("PAGO_") && line.credit > 0) && line.accountId !== clearing
    ))) throw new FinancialRuleError("Los cobros y el ingreso de repuestos deben compartir la cuenta puente POS.");
  });
}

export async function accountForPosReturn(tx: Prisma.TransactionClient, actor: FinancialTransactionActor, returnId: string, retry = false) {
  const configuredMode = autoPostingMode();
  const returned = await tx.posSaleReturn.findUniqueOrThrow({ where: { id: returnId }, include: { items: { include: { saleItem: true } } } });
  const original = await tx.operationalPosting.findUnique({ where: { key: `POS_SALE:${returned.saleId}` }, include: { postingRecord: true } });
  if (configuredMode === "off" && !original) return;
  const mode = configuredMode === "off" ? retry ? "transition" : "deferred" : configuredMode;
  const fact: PosEntry = {
    event: "POS_DEVOLUCION", sourceType: "POS_RETURN", sourceId: returned.id, branchId: returned.branchId,
    documentDate: returned.createdAt, description: `Devolución POS ${returned.returnNumber}`, sourceDetails: { saleId: returned.saleId },
  };
  const saved = original?.draft as PostingJournalDraft | null | undefined;
  const originatingCurrency = original?.postingRecord?.currency ?? (mode === "preview" ? original?.functionalCurrency : null);
  if (!saved?.lines.length || !original?.exchangeRate || !originatingCurrency ||
      (mode !== "preview" && original.postingRecord?.status !== "CONTABILIZADO")) {
    fact.blockedReason = "La venta de origen debe tener un asiento POS activo y verificable.";
  }
  const preceding = await tx.posSaleReturn.findMany({ where: { saleId: returned.saleId, OR: [
    { createdAt: { lt: returned.createdAt } }, { createdAt: returned.createdAt, id: { lt: returned.id } },
  ] }, include: { items: { include: { saleItem: { select: { tax: true, quantity: true } } } } } });
  const priorQuantities = new Map<string, { quantity: Prisma.Decimal; tax: Prisma.Decimal; sold: Prisma.Decimal }>();
  let priorTotal = zero();
  for (const previous of preceding) {
    priorTotal = priorTotal.plus(previous.cashRefunded);
    for (const line of previous.items) {
      const quantity = priorQuantities.get(line.saleItemId)?.quantity ?? zero();
      priorQuantities.set(line.saleItemId, { quantity: quantity.plus(line.quantity), tax: line.saleItem.tax, sold: line.saleItem.quantity });
    }
  }
  const prorateTax = (tax: Prisma.Decimal, sold: Prisma.Decimal, quantity: Prisma.Decimal) => tax.times(quantity).div(sold).toDecimalPlaces(2);
  const priorTax = [...priorQuantities.values()].reduce((sum, line) => sum.plus(prorateTax(line.tax, line.sold, line.quantity)), zero());
  let tax = zero();
  for (const item of returned.items) {
    const previous = priorQuantities.get(item.saleItemId)?.quantity ?? zero();
    const saleLine = item.saleItem;
    tax = tax.plus(prorateTax(saleLine.tax, saleLine.quantity, previous.plus(item.quantity))
      .minus(prorateTax(saleLine.tax, saleLine.quantity, previous)));
  }
  if (tax.gt(returned.cashRefunded)) fact.blockedReason = "El desglose tributario excede el reembolso registrado.";
  return postPosEntry(tx, actor, mode, fact, returned.cashRefunded, (convert, functionalTotal) => {
    const priorNet = priorTotal.minus(priorTax);
    const net = convert(priorNet.plus(returned.cashRefunded).minus(tax)).minus(convert(priorNet));
    return { SUBTOTAL: net.toFixed(2), IMPUESTO: functionalTotal.minus(net).toFixed(2) };
  }, async ({ draft }) => {
    const cash = saved?.lines.find((line) => line.component === "PAGO_EFECTIVO" && line.debit > 0)?.accountId;
    const revenue = (component: string) => saved?.lines.find((line) => line.component === component && line.credit > 0)?.accountId;
    if (!cash || draft.lines.some((line) => line.accountId !== (line.debit > 0 ? revenue(line.component) : cash))) {
      throw new FinancialRuleError("La devolución debe revertir el ingreso y el IVA de la venta original contra su cuenta de efectivo.");
    }
  }, original?.exchangeRate && originatingCurrency
    ? { currency: originatingCurrency, rate: original.exchangeRate, priorTotal } : undefined);
}

export async function accountForPosReceipt(tx: Prisma.TransactionClient, actor: FinancialTransactionActor, input: {
  id: string; branchId: string; number: string; receivedAt: Date; subtotal: Prisma.Decimal; tax: Prisma.Decimal;
  items?: Prisma.InputJsonArray;
}) {
  const mode = autoPostingMode();
  if (mode === "off") return;
  const total = input.subtotal.plus(input.tax);
  return postPosEntry(tx, actor, mode, {
    event: "POS_RECEPCION", sourceType: "POS_RECEIPT", sourceId: input.id, branchId: input.branchId,
    documentDate: input.receivedAt, description: `Recepción POS de orden ${input.number}`,
    sourceDetails: { number: input.number, subtotal: input.subtotal.toFixed(2), tax: input.tax.toFixed(2), items: input.items ?? [] },
  }, total, (convert) => ({
    SUBTOTAL: convert(input.subtotal).toFixed(2), IMPUESTO: convert(total).minus(convert(input.subtotal)).toFixed(2),
  }));
}

export async function accountForPosShiftClose(tx: Prisma.TransactionClient, actor: FinancialTransactionActor, input: {
  id: string; branchId: string; closedAt: Date; difference: number;
}, retry = false) {
  const configuredMode = autoPostingMode();
  if (configuredMode === "off" && !retry) {
    if (input.difference === 0) return;
    const sales = await tx.posSale.findMany({ where: { shiftId: input.id }, select: { id: true } });
    const tracked = await tx.operationalPosting.findFirst({
      where: { key: { in: sales.map(({ id }) => `POS_SALE:${id}`) } }, select: { key: true },
    });
    if (!tracked) return;
  }
  const mode = configuredMode === "off" ? retry ? "transition" : "deferred" : configuredMode;
  const amount = new Prisma.Decimal(input.difference).abs();
  return postPosEntry(tx, actor, mode, {
    event: "POS_CIERRE", sourceType: "POS_SHIFT_CLOSE", sourceId: input.id, branchId: input.branchId,
    documentDate: input.closedAt, description: `Diferencia de cierre de turno POS ${input.id}`,
  }, amount, (convert) => ({
    [input.difference > 0 ? "DIFERENCIA_SOBRANTE" : "DIFERENCIA_FALTANTE"]: convert(amount).toFixed(2),
  }));
}
