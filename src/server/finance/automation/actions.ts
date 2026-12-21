"use server";

import { Prisma } from "@prisma/client";

import { getPrisma } from "@/server/db/prisma";
import { autoPostingMode } from "@/server/finance/automation/mode";
import { authorizeFinancialFoundation } from "@/server/finance/context";
import { inFunctionalCurrency, parseDocumentExchangeRate } from "@/server/finance/accounting-values";
import { crmMoney } from "@/server/finance/crm/use-cases/draft-values";
import { runFinancialTransaction } from "@/server/finance/transaction";
import { lockUnit } from "@/server/inventory/service";
import { confirmSaleTerms, processMotorcycleSaleFinance } from "@/server/operations/use-cases/sale-finance";
import { reverseMotorcycleDelivery } from "@/server/operations/use-cases/reverse-motorcycle-delivery";
import { accountForPosReceipt, accountForPosReturn, accountForPosSale, accountForPosShiftClose } from "@/server/pos/use-cases/accounting";
import { postPurchaseReturnAllocation, purchaseReturnDetails } from "@/server/pos/use-cases/purchase-return-accounting";
import { isSupportedCurrency } from "@/shared/operating-currencies";

const routes = ["/panel/contabilidad/gestion/aprobaciones", "/panel/contabilidad/gestion/configuracion", "/panel/ventas"];

export async function reverseMotorcycleDeliveryAction(form: FormData) {
  const auth = await authorizeFinancialFoundation("configure");
  if (!auth.ok) return auth;
  const saleId = String(form.get("saleId") ?? "");
  const reason = String(form.get("reason") ?? "").trim();
  if (!/^[\w-]{1,128}$/.test(saleId) || !reason || reason.length > 500 || form.get("physicalReturn") !== "on") {
    return { ok: false as const, error: "Confirma el retorno físico e indica el motivo de la reversión." };
  }
  return runFinancialTransaction({
    actor: auth.actor, revalidate: [...routes, "/panel/inventario", "/panel/contabilidad/gestion/cobros"],
    run: (ctx) => reverseMotorcycleDelivery(ctx, saleId, reason),
  });
}

export async function regularizeMotorcycleFinance(form: FormData) {
  const auth = await authorizeFinancialFoundation("configure");
  if (!auth.ok) return auth;
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const saleNumber = field("saleNumber");
  const evidence = field("evidence");
  if (!saleNumber || !evidence || evidence.length > 500) {
    return { ok: false as const, error: "Indica número de venta y respaldo de la regularización." };
  }
  return runFinancialTransaction({ actor: auth.actor, revalidate: routes, run: async (ctx) => {
    const { tx, actor } = ctx;
    const sale = await tx.sale.findUnique({ where: { saleNumber } });
    if (!sale) return ctx.fail("La venta no existe.");
    await tx.$queryRaw`SELECT id FROM sales WHERE id = ${sale.id} FOR UPDATE`;
    if (await tx.operationalPosting.findFirst({ where: {
      key: `MOTO_SALE:${sale.id}`, postingRecord: { status: "CONTABILIZADO" },
    } })) return ctx.fail("La venta ya tiene un asiento activo.");
    const lockedSale = await tx.sale.findUniqueOrThrow({ where: { id: sale.id } });
    let terms = await tx.motorcycleSaleFinance.findUnique({ where: { saleId: sale.id } });
    if (!terms) {
      const code = field("taxCode").toUpperCase();
      const day = new Date(lockedSale.soldAt.toISOString().slice(0, 10));
      const rule = code ? await tx.crmTaxRule.findFirst({
        where: { code, effectiveFrom: { lte: day }, OR: [{ effectiveTo: null }, { effectiveTo: { gte: day } }] },
        orderBy: { effectiveFrom: "desc" },
      }) : null;
      if (code && !rule) return ctx.fail("El código de IVA no estaba vigente en la fecha de la venta.");
      const taxId = field("payerTaxId");
      const payers = taxId ? await tx.thirdParty.findMany({
        where: { branchId: sale.branchId, taxId, type: "CLIENTE", customerId: null, isActive: true },
        select: { id: true }, take: 2,
      }) : [];
      if (taxId && payers.length !== 1) return ctx.fail("Identifica un único pagador contractual activo en la sucursal.");
      await confirmSaleTerms(tx, lockedSale, {
        subtotal: field("subtotal"), currency: field("currency"), taxRuleId: rule?.id,
        taxExemptionReason: field("taxExemptionReason"), dueDate: field("dueDate"), payerThirdPartyId: payers[0]?.id,
      });
      terms = await tx.motorcycleSaleFinance.findUniqueOrThrow({ where: { saleId: sale.id } });
    }
    if (!terms.exchangeRate || !terms.functionalCurrency || !terms.functionalTotal) {
      const policy = await tx.crmFinancePolicy.findUnique({ where: { id: "main" } });
      if (!policy || !isSupportedCurrency(policy.functionalCurrency)) return ctx.fail("Configura la moneda funcional del libro.");
      const rate = terms.currency === policy.functionalCurrency ? new Prisma.Decimal(1) : parseDocumentExchangeRate(field("rate"));
      if (!rate?.gt(0)) return ctx.fail("Indica la tasa histórica publicada en el respaldo.");
      const functionalTotal = inFunctionalCurrency(terms.total, rate);
      if (functionalTotal.lte(0) || functionalTotal.gt("9999999999.99")) return ctx.fail("Importe funcional fuera de rango.");
      await tx.motorcycleSaleFinance.update({ where: { saleId: sale.id }, data: {
        exchangeRate: rate, exchangeEvidence: evidence, functionalTotal, functionalCurrency: policy.functionalCurrency,
      } });
    }
    await tx.userAuditLog.create({ data: {
      actorUserId: actor.userId, action: "MOTORCYCLE_FINANCE_REGULARIZED", targetType: "Sale", targetId: sale.id, description: evidence,
    } });
    const result = await processMotorcycleSaleFinance(tx, actor, "preview", sale.id,
      lockedSale.status === "ENTREGADA" ? "RECOGNITION" : "CAPTURE");
    return { status: result.status, message: result.message };
  } });
}

export async function recoverPosReturnByNumber(form: FormData) {
  const auth = await authorizeFinancialFoundation("configure");
  if (!auth.ok) return auth;
  const returnNumber = String(form.get("returnNumber") ?? "").trim();
  const source = await getPrisma().posSaleReturn.findUnique({ where: { returnNumber }, select: { id: true } });
  return source ? retryOperationalPosting(`POS_RETURN:${source.id}`) : { ok: false as const, error: "No se encontró la devolución." };
}

export async function retryOperationalPosting(key: string) {
  const auth = await authorizeFinancialFoundation("configure");
  if (!auth.ok) return auth;
  const mode = autoPostingMode();
  if (typeof key !== "string" || !/^[A-Z_]+:[\w-]{1,128}$/.test(key)) {
    return { ok: false as const, error: "Operación inválida." };
  }
  return runFinancialTransaction({ actor: auth.actor, revalidate: routes, timeoutMs: 20_000, run: async (ctx) => {
    let existing = await ctx.tx.operationalPosting.findUnique({ where: { key } });
    if (!existing && key.startsWith("POS_RETURN:")) {
      const returned = await ctx.tx.posSaleReturn.findUnique({
        where: { id: key.slice("POS_RETURN:".length) }, select: { id: true, saleId: true },
      });
      if (returned && await ctx.tx.operationalPosting.findUnique({ where: { key: `POS_SALE:${returned.saleId}` } })) {
        await ctx.tx.$queryRaw`SELECT id FROM pos_sales WHERE id = ${returned.saleId} FOR UPDATE`;
        await accountForPosReturn(ctx.tx, ctx.actor, returned.id, true);
        existing = await ctx.tx.operationalPosting.findUnique({ where: { key } });
      }
    }
    if (!existing) return ctx.fail("La operación no existe.");
    if (mode === "off" && !["POS_RETURN", "POS_SHIFT_CLOSE", "MOTO_SALE", "MOTO_SALE_COST", "POS_PURCHASE_RETURN"].includes(existing.sourceType)) {
      return ctx.fail("La contabilización automática está desactivada para este origen.");
    }
    if (existing.sourceType === "MOTO_SALE" || existing.sourceType === "MOTO_SALE_COST") {
      await ctx.tx.$queryRaw`SELECT id FROM sales WHERE id = ${existing.sourceId} FOR UPDATE`;
    }
    await ctx.tx.$queryRaw`SELECT key FROM operational_postings WHERE key = ${key} FOR UPDATE`;
    const posting = await ctx.tx.operationalPosting.findUniqueOrThrow({ where: { key } });
    if (posting.postingRecordId) return { status: posting.status, message: posting.message };
    const { tx, actor } = ctx;
    switch (posting.sourceType) {
      case "MOTO_SALE":
      case "MOTO_SALE_COST": {
        const sale = await tx.sale.findUniqueOrThrow({ where: { id: posting.sourceId }, select: { status: true } });
        await processMotorcycleSaleFinance(tx, actor, mode === "off" ? "transition" : mode,
          posting.sourceId, sale.status === "ENTREGADA" ? "RECOGNITION" : "CAPTURE");
        break;
      }
      case "POS_SALE": await accountForPosSale(tx, actor, posting.sourceId); break;
      case "POS_RETURN": await accountForPosReturn(tx, actor, posting.sourceId, true); break;
      case "POS_RECEIPT": {
        const detail = posting.sourceDetails;
        if (!detail || typeof detail !== "object" || Array.isArray(detail) || typeof detail.number !== "string" ||
            typeof detail.subtotal !== "string" || typeof detail.tax !== "string") return ctx.fail("La recepción requiere conciliación de su desglose.");
        await accountForPosReceipt(tx, actor, { id: posting.sourceId, branchId: posting.branchId,
          number: detail.number, receivedAt: posting.documentDate, subtotal: crmMoney(detail.subtotal, false),
          tax: crmMoney(detail.tax, false), items: Array.isArray(detail.items) ? detail.items : undefined });
        break;
      }
      case "POS_PURCHASE_RETURN": {
        const detail = purchaseReturnDetails(posting.sourceDetails);
        if (!detail) return ctx.fail("La devolución requiere su desglose histórico.");
        await postPurchaseReturnAllocation(tx, actor, { id: posting.sourceId, branchId: posting.branchId, date: posting.documentDate, detail }, true);
        break;
      }
      case "POS_SHIFT_CLOSE": {
        const shift = await tx.posCashShift.findUniqueOrThrow({ where: { id: posting.sourceId } });
        if (shift.status !== "CERRADO" || !shift.closedAt || !shift.difference) return ctx.fail("El turno carece de un cierre confirmado.");
        await accountForPosShiftClose(tx, actor, { id: shift.id, branchId: shift.branchId, closedAt: shift.closedAt, difference: shift.difference.toNumber() }, true);
        break;
      }
      default: return ctx.fail("Origen de contabilización desconocido.");
    }
    return tx.operationalPosting.findUniqueOrThrow({ where: { key }, select: { status: true, message: true } });
  } });
}

export async function confirmMotorcycleAcquisitionCost(form: FormData) {
  const auth = await authorizeFinancialFoundation("configure");
  if (!auth.ok) return auth;
  const vin = String(form.get("vin") ?? "").trim().toUpperCase();
  const currency = String(form.get("currency") ?? "");
  const reason = String(form.get("evidence") ?? "").trim().slice(0, 500);
  if (!vin || !reason || !isSupportedCurrency(currency)) return { ok: false as const, error: "Indica VIN, moneda y respaldo del costo." };
  return runFinancialTransaction({ actor: auth.actor, revalidate: routes, run: async (ctx) => {
    const unit = await ctx.tx.motorcycleUnit.findUnique({ where: { chassisNumber: vin }, select: { id: true } });
    if (!unit) return ctx.fail("El VIN no existe.");
    await lockUnit(ctx.tx, unit.id);
    const cost = Number(form.get("cost"));
    if (!Number.isFinite(cost) || cost <= 0 || !/^\d{1,10}(\.\d{1,2})?$/.test(String(form.get("cost")))) return ctx.fail("El costo es inválido.");
    const sale = await ctx.tx.sale.findUnique({ where: { motorcycleUnitId: unit.id }, select: { id: true } });
    const postings = sale ? await ctx.tx.operationalPosting.findMany({
      where: { key: { in: [`MOTO_SALE:${sale.id}`, `MOTO_SALE_COST:${sale.id}`] } }, select: { sourceType: true, status: true },
    }) : [];
    const awaitingCost = postings.some(({ sourceType, status }) => sourceType === "MOTO_SALE_COST" && status === "PENDING_POSTING");
    if (!awaitingCost && postings.some(({ status }) => status === "POSTED")) {
      return ctx.fail("La entrega ya está contabilizada. El costo requiere un ajuste contable.");
    }
    const updated = await ctx.tx.motorcycleUnit.updateMany({ where: { id: unit.id, acquisitionCost: null }, data: {
      acquisitionCost: new Prisma.Decimal(String(form.get("cost"))), acquisitionCurrency: currency,
    } });
    if (!updated.count) return ctx.fail("La unidad ya tiene un costo confirmado.");
    await ctx.tx.userAuditLog.create({ data: {
      actorUserId: ctx.actor.userId, action: "MOTORCYCLE_COST_CONFIRMED", targetType: "MotorcycleUnit", targetId: unit.id, description: reason,
    } });
    return { vin };
  } });
}
