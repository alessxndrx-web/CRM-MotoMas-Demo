import { Prisma, type Sale } from "@prisma/client";

import { inFunctionalCurrency, taxOnBase, taxRuleIsEffective } from "@/server/finance/accounting-values";
import { type AutoPostingMode } from "@/server/finance/automation/mode";
import { recordOperationalPosting, type OperationalFact } from "@/server/finance/automation/service";
import { crmDate, crmMoney } from "@/server/finance/crm/use-cases/draft-values";
import { FinancialRuleError } from "@/server/finance/errors";
import { officialCurrencyConversion } from "@/server/finance/official-exchange";
import { createAccountMappingResolver, type ResolvedPostingAccounts } from "@/server/finance/posting/mapping";
import type { PostingComponentValue } from "@/server/finance/posting/shared";
import { createDocument as createReceivable } from "@/server/finance/receivables/repository";
import { financialTransactionContext, type FinancialTransactionActor } from "@/server/finance/transaction";
import { isSupportedCurrency } from "@/shared/operating-currencies";
import { unmatchedReservationPayment } from "@/server/operations/use-cases/reservation-finance-evidence";

export type SaleFinancialInput = {
  subtotal: string;
  currency: string;
  taxRuleId?: string;
  taxExemptionReason?: string;
  payerThirdPartyId?: string;
  dueDate?: string;
};

export async function confirmSaleTerms(tx: Prisma.TransactionClient, sale: Sale, input: SaleFinancialInput) {
  const policy = await tx.crmFinancePolicy.findUnique({ where: { id: "main" } });
  if (!isSupportedCurrency(input.currency)) throw new FinancialRuleError("Moneda de venta inválida.");

  let subtotal, dueDate;
  try {
    subtotal = crmMoney(input.subtotal);
    dueDate = input.dueDate ? crmDate(input.dueDate) : null;
  } catch (error) {
    throw new FinancialRuleError(error instanceof Error ? error.message : "Condiciones de venta no válidas.");
  }
  const day = new Date(`${sale.soldAt.toISOString().slice(0, 10)}T00:00:00Z`);
  if ((dueDate && dueDate < day) || (sale.type === "FINANCIAMIENTO_EXTERNO" && !dueDate)) {
    throw new FinancialRuleError("Indica el vencimiento acordado, igual o posterior a la fecha de venta.");
  }
  const rule = input.taxRuleId
    ? await tx.crmTaxRule.findUnique({ where: { id: input.taxRuleId } })
    : null;
  if (input.taxRuleId && (!rule || !taxRuleIsEffective(rule, day) || (policy?.taxRegime && rule.regime !== policy.taxRegime))) {
    throw new FinancialRuleError("La regla de IVA debe estar vigente y corresponder al régimen configurado.");
  }
  const exemption = typeof input.taxExemptionReason === "string" ? input.taxExemptionReason.trim() : "";
  if (!rule && (!exemption || exemption.length > 500)) {
    throw new FinancialRuleError("Selecciona la regla vigente de IVA o documenta el motivo de la exención.");
  }
  const payer = input.payerThirdPartyId ? await tx.thirdParty.findFirst({ where: {
    id: input.payerThirdPartyId, branchId: sale.branchId, isActive: true, type: "CLIENTE", customerId: null,
  } }) : null;
  if ((input.payerThirdPartyId && !payer) || (Boolean(payer) !== (sale.type === "FINANCIAMIENTO_EXTERNO"))) {
    throw new FinancialRuleError("Selecciona una financiera activa de esta sucursal para el crédito.");
  }
  const customer = await tx.customer.findUniqueOrThrow({ where: { id: sale.customerId }, select: { name: true } });
  const tax = rule ? taxOnBase(subtotal, rule.rate) : new Prisma.Decimal(0);
  const total = subtotal.plus(tax);
  if (total.gt("9999999999.99")) throw new FinancialRuleError("El total supera el máximo admitido.");
  const functionalCurrency = policy && isSupportedCurrency(policy.functionalCurrency) ? policy.functionalCurrency : null;
  const conversion = functionalCurrency && officialCurrencyConversion(total, input.currency, functionalCurrency, sale.soldAt);
  if (conversion && (conversion.functionalTotal.gt("9999999999.99") || conversion.functionalTotal.lte(0))) {
    throw new FinancialRuleError("El monto convertido supera los límites contables.");
  }
  await tx.motorcycleSaleFinance.create({ data: {
    saleId: sale.id, currency: input.currency, subtotal, tax, total,
    taxRuleId: rule?.id, taxRate: rule?.rate, payerThirdPartyId: payer?.id,
    payerName: payer?.name ?? customer.name, dueDate, functionalCurrency,
    exchangeRate: conversion ? conversion.exchangeRate : null,
    exchangeEvidence: conversion ? conversion.evidence : null,
    functionalTotal: conversion ? conversion.functionalTotal : null,
  } });
  if (!rule) await tx.userAuditLog.create({ data: {
    actorUserId: sale.sellerId, action: "MOTORCYCLE_TAX_EXEMPTION", targetType: "Sale", targetId: sale.id, description: exemption,
  } });
}

export async function processMotorcycleSaleFinance(
  tx: Prisma.TransactionClient,
  actor: FinancialTransactionActor,
  mode: Exclude<AutoPostingMode, "off"> | "deferred",
  saleId: string,
  stage: OperationalFact["stage"],
) {
  const ctx = financialTransactionContext(tx, actor);
  const sale = await tx.sale.findUniqueOrThrow({ where: { id: saleId }, include: {
    financeTerms: { include: { taxRule: true } },
    motorcycleUnit: true,
  } });
  const terms = sale.financeTerms;
  const documentDate = stage === "RECOGNITION" ? sale.deliveredAt ?? sale.soldAt : sale.soldAt;
  const fact: OperationalFact = {
    event: "VENTA_MOTO_ENTREGA", sourceType: "MOTO_SALE", sourceId: sale.id, branchId: sale.branchId,
    stage, documentDate, description: `Entrega de motocicleta ${sale.saleNumber}`,
    currency: terms?.currency, functionalCurrency: terms?.functionalCurrency,
    exchangeRate: terms?.exchangeRate, functionalTotal: terms?.functionalTotal,
  };
  if (!terms?.exchangeRate || !terms.functionalTotal || !terms.functionalCurrency) {
    return recordOperationalPosting(ctx, mode, {
      ...fact, blockedReason: terms ? "Falta la moneda funcional o el tipo de cambio oficial de la venta." : "Faltan las condiciones financieras confirmadas de la venta.",
    });
  }
  const rate = terms.exchangeRate;
  const functionalTotal = terms.functionalTotal;
  const unit = sale.motorcycleUnit;
  const cost = unit.acquisitionCost && unit.acquisitionCost.gt(0) && unit.acquisitionCurrency &&
    isSupportedCurrency(unit.acquisitionCurrency) && isSupportedCurrency(terms.functionalCurrency)
    ? officialCurrencyConversion(unit.acquisitionCost, unit.acquisitionCurrency, terms.functionalCurrency, unit.entryDate)?.functionalTotal
    : null;
  const costFact: OperationalFact = {
    ...fact, sourceType: "MOTO_SALE_COST", description: `Costo de entrega ${sale.saleNumber}`,
    functionalTotal: cost, amounts: cost ? { COSTO_VENTA: cost.toFixed(2) } : undefined,
    blockedReason: cost ? undefined : "Confirma el costo de la unidad para descargar inventario.",
  };
  const alreadyPosted = stage === "RECOGNITION" && await tx.operationalPosting.findUnique({
    where: { key: `MOTO_SALE:${saleId}` },
  });
  if (alreadyPosted && alreadyPosted.status === "POSTED") {
    const separate = await tx.operationalPosting.findUnique({ where: { key: `MOTO_SALE_COST:${saleId}` } });
    if (separate?.status === "PENDING_POSTING") await recordOperationalPosting(ctx, mode, costFact);
    return alreadyPosted;
  }
  const cashDocuments = await tx.cashDocument.findMany({
    where: {
      branchId: sale.branchId, type: { in: ["FACTURA", "RECIBO"] }, status: "EMITIDO",
      OR: [
        { saleId: sale.id },
        ...(sale.reservationId ? [{ saleId: null, reservationId: sale.reservationId }] : []),
      ],
    },
    include: { payments: true },
  });
  const invoices = cashDocuments.filter((document) => document.type === "FACTURA");
  const receipts = cashDocuments.filter((document) => document.type === "RECIBO" && document.payments.length > 0);
  if (sale.reservationId) {
    const unmatched = await unmatchedReservationPayment(tx, {
      reservationId: sale.reservationId, branchId: sale.branchId, customerId: sale.customerId,
    }, cashDocuments.flatMap((document) => document.payments));
    if (unmatched) return recordOperationalPosting(ctx, mode, { ...fact, blockedReason: unmatched });
  }
  const accountingInvoice = await tx.accountingDocument.findFirst({
    where: {
      type: "FACTURA", status: { not: "ANULADO" },
      OR: [{ saleId }, { cashDocumentId: { in: cashDocuments.map(({ id }) => id) } },
        ...(sale.reservationId ? [{ reservationId: sale.reservationId }] : [])],
    },
    select: { id: true },
  });
  const priorCash = invoices[0];
  if (priorCash || accountingInvoice) {
    // A pre-existing invoice is financial evidence. Automatic recognition must never replace it.
    if (stage === "RECOGNITION" && invoices.length === 1 && !accountingInvoice &&
        priorCash.currency === terms.currency && terms.currency === terms.functionalCurrency &&
        priorCash.total.equals(terms.total) && priorCash.tax.equals(terms.tax) && priorCash.subtotal.equals(terms.subtotal) &&
        priorCash.payments.reduce((sum, payment) => sum.plus(payment.amount), new Prisma.Decimal(0)).equals(terms.total)) {
      const prior = await tx.postingRecord.findFirst({ where: {
        sourceType: "CASH_DOCUMENT", sourceId: priorCash.id, status: "CONTABILIZADO", event: "CAJA_FACTURA",
      } });
      if (prior?.currency === terms.functionalCurrency) {
        await recordOperationalPosting(ctx, mode, costFact);
        return recordOperationalPosting(ctx, mode, { ...fact, warning: "Factura emitida y cobrada en Caja vinculada." }, { existingPostingRecordId: prior.id });
      }
    }
    return recordOperationalPosting(ctx, mode, { ...fact, blockedReason: "La venta tiene un documento previo. Revisa su asiento y saldo en Caja o Contabilidad antes de reconocer otro." });
  }

  let paid = new Prisma.Decimal(0);
  let advanceAccountId: string | undefined;
  for (const receipt of receipts) {
    const receiptAmount = receipt.payments.reduce((sum, payment) => sum.plus(payment.amount), new Prisma.Decimal(0));
    const ledger = await tx.postingRecord.findFirst({ where: {
      sourceType: "CASH_DOCUMENT", sourceId: receipt.id, event: "CAJA_RECIBO", status: "CONTABILIZADO",
    }, include: { journalEntry: { include: { lines: { include: { account: { select: { type: true } } } } } } } });
    const liability = ledger?.journalEntry.lines.filter((line) => line.account.type === "PASIVO" && line.credit.gt(0));
    const hasApplied = await tx.receivablePayment.findFirst({ where: { cashPaymentId: { in: receipt.payments.map(({ id }) => id) } }, select: { id: true } });
    if (!rate.equals(1) || receipt.currency !== terms.currency || liability?.length !== 1 ||
        !liability[0].credit.equals(receiptAmount) || (advanceAccountId && advanceAccountId !== liability[0].accountId) || hasApplied) {
      return recordOperationalPosting(ctx, mode, { ...fact, blockedReason: "Un recibo vinculado requiere conciliación. Solo se aplican anticipos contabilizados a un pasivo y sin otra aplicación, en la moneda del libro." });
    }
    advanceAccountId = liability[0].accountId;
    paid = paid.plus(receiptAmount);
  }
  if (paid.gt(terms.total)) return recordOperationalPosting(ctx, mode, { ...fact, blockedReason: "Los anticipos registrados superan el importe confirmado." });
  const outstanding = terms.total.minus(paid);
  fact.sourceDetails = { advances: receipts.map(({ id }) => id) };

  const functionalSubtotal = inFunctionalCurrency(terms.subtotal, rate);
  const functionalTax = functionalTotal.minus(functionalSubtotal);
  if (!cost) {
    fact.warning = "Costo unitario ausente o sin conversión histórica. Requiere revisión contable.";
    if (mode === "strict" && stage === "RECOGNITION") fact.blockedReason = fact.warning;
    if (stage === "RECOGNITION" && mode !== "strict" && !await tx.userAuditLog.findFirst({ where: {
      action: "MOTORCYCLE_COST_PENDING", targetType: "Sale", targetId: sale.id,
    }, select: { id: true } })) {
      await tx.userAuditLog.create({ data: {
        actorUserId: actor.userId, action: "MOTORCYCLE_COST_PENDING", targetType: "Sale", targetId: sale.id, description: fact.warning,
      } });
    }
  }
  fact.amounts = {
    SUBTOTAL: functionalSubtotal.toFixed(2),
    IMPUESTO: functionalTax.toFixed(2),
    ABONO_APLICADO: paid.toFixed(2),
    COSTO_VENTA: cost?.toFixed(2),
  };

  const mapped = new Map<PostingComponentValue, ResolvedPostingAccounts>();
  const resolve = createAccountMappingResolver(tx);
  const result = await recordOperationalPosting(ctx, mode, fact, {
    resolver: async (input) => {
      const existing = mapped.get(input.component);
      if (existing) return existing;
      const accounts = await resolve(input);
      if (accounts) mapped.set(input.component, accounts);
      return accounts;
    },
    validateDraft: async () => {
      const gross = mapped.get("SUBTOTAL") ?? mapped.get("IMPUESTO");
      const taxMapping = mapped.get("IMPUESTO");
      const advance = mapped.get("ABONO_APLICADO");
      const debit = gross && await tx.chartAccount.findUnique({ where: { id: gross.debitAccountId }, select: { type: true } });
      if (!gross || debit?.type !== "ACTIVO" || (taxMapping && (taxMapping.debitAccountId !== gross.debitAccountId ||
        taxMapping.creditAccountId !== terms.taxRule?.creditAccountId))) {
        throw new FinancialRuleError("Configura la misma cuenta de activo para la cartera e IVA, y usa la cuenta acreedora de la regla de IVA confirmada.");
      }
      if (advance && (advance.debitAccountId !== advanceAccountId || advance.creditAccountId !== gross.debitAccountId)) {
        throw new FinancialRuleError("El mapeo del anticipo debe liberar su cuenta de pasivo contra la cartera de la venta.");
      }
    },
    prepareDocument: async () => {
      const customerId = terms.payerThirdPartyId ? null : sale.customerId;
      const baseNumber = `INT-${sale.saleNumber}`;
      const previous = await tx.accountingDocument.count({ where: {
        saleId: sale.id, documentNumber: { startsWith: baseNumber }, status: "ANULADO",
      } });
      const document = await tx.accountingDocument.create({ data: {
        saleId: sale.id, branchId: sale.branchId, customerId,
        thirdPartyId: terms.payerThirdPartyId, thirdPartyName: terms.payerName,
        documentNumber: previous ? `${baseNumber}-R${previous}` : baseNumber, type: "FACTURA", status: "CONTABILIZADO",
        documentDate, origin: "CONTABILIDAD", concept: fact.description,
        subtotal: terms.subtotal, tax: terms.tax, appliedPayment: paid, total: outstanding, currency: terms.currency,
        createdByUserId: sale.sellerId, postedByUserId: actor.userId, postedAt: new Date(),
      } });
      if (outstanding.isZero()) return document.id;
      const receivable = await createReceivable(tx, {
        origin: "CONTABILIDAD", accountingDocumentId: document.id, branchId: sale.branchId, customerId,
        thirdPartyId: terms.payerThirdPartyId, partyName: terms.payerName, documentNumber: document.documentNumber,
        issuedAt: documentDate, dueDate: terms.dueDate, originalAmount: outstanding, currency: terms.currency,
        createdByUserId: actor.userId,
      });
      const control = (mapped.get("SUBTOTAL") ?? mapped.get("IMPUESTO"))!;
      await tx.crmReceivableBasis.create({ data: {
        receivableId: receivable.id, accountId: control.debitAccountId, currency: terms.currency,
        exchangeRate: rate, carryingAmount: functionalTotal.minus(paid), asOf: documentDate,
        evidence: terms.exchangeEvidence ?? "Importe en moneda funcional", approvedById: actor.userId,
      } });
      return document.id;
    },
  });
  if (!cost && stage === "RECOGNITION" && result.status === "POSTED") {
    await recordOperationalPosting(ctx, mode, costFact);
  }
  return result;
}
