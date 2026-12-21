"use server";

import { Prisma } from "@prisma/client";

import { autoPostingMode } from "@/server/finance/automation/mode";
import { authorizeFinancialFoundation } from "@/server/finance/context";
import { crmMoney } from "@/server/finance/crm/use-cases/draft-values";
import { runFinancialTransaction } from "@/server/finance/transaction";
import { lockUnit } from "@/server/inventory/service";
import { processMotorcycleSaleFinance } from "@/server/operations/use-cases/sale-finance";
import { accountForPosReceipt, accountForPosReturn, accountForPosSale, accountForPosShiftClose } from "@/server/pos/use-cases/accounting";
import { isSupportedCurrency } from "@/shared/operating-currencies";

const routes = ["/panel/contabilidad/gestion/aprobaciones", "/panel/contabilidad/gestion/configuracion", "/panel/ventas"];

export async function retryOperationalPosting(key: string) {
  const auth = await authorizeFinancialFoundation("configure");
  if (!auth.ok) return auth;
  const mode = autoPostingMode();
  if (mode === "off") return { ok: false as const, error: "La contabilización automática está desactivada." };
  if (typeof key !== "string" || !/^[A-Z_]+:[\w-]{1,128}$/.test(key)) {
    return { ok: false as const, error: "Operación inválida." };
  }
  return runFinancialTransaction({ actor: auth.actor, revalidate: routes, timeoutMs: 20_000, run: async (ctx) => {
    const existing = await ctx.tx.operationalPosting.findUnique({ where: { key } });
    if (!existing) return ctx.fail("La operación no existe.");
    if (existing.sourceType === "MOTO_SALE") {
      await ctx.tx.$queryRaw`SELECT id FROM sales WHERE id = ${existing.sourceId} FOR UPDATE`;
    }
    await ctx.tx.$queryRaw`SELECT key FROM operational_postings WHERE key = ${key} FOR UPDATE`;
    const posting = await ctx.tx.operationalPosting.findUniqueOrThrow({ where: { key } });
    if (posting.postingRecordId) return { status: posting.status, message: posting.message };
    const { tx, actor } = ctx;
    switch (posting.sourceType) {
      case "MOTO_SALE": {
        const sale = await tx.sale.findUniqueOrThrow({ where: { id: posting.sourceId }, select: { status: true } });
        await processMotorcycleSaleFinance(tx, actor, mode, posting.sourceId, sale.status === "ENTREGADA" ? "RECOGNITION" : "CAPTURE");
        break;
      }
      case "POS_SALE": await accountForPosSale(tx, actor, posting.sourceId); break;
      case "POS_RETURN": await accountForPosReturn(tx, actor, posting.sourceId); break;
      case "POS_RECEIPT": {
        const detail = posting.sourceDetails;
        if (!detail || typeof detail !== "object" || Array.isArray(detail) || typeof detail.number !== "string" ||
            typeof detail.subtotal !== "string" || typeof detail.tax !== "string") return ctx.fail("La recepción requiere conciliación de su desglose.");
        await accountForPosReceipt(tx, actor, { id: posting.sourceId, branchId: posting.branchId,
          number: detail.number, receivedAt: posting.documentDate, subtotal: crmMoney(detail.subtotal, false), tax: crmMoney(detail.tax, false) });
        break;
      }
      case "POS_SHIFT_CLOSE": {
        const shift = await tx.posCashShift.findUniqueOrThrow({ where: { id: posting.sourceId } });
        if (shift.status !== "CERRADO" || !shift.closedAt || !shift.difference) return ctx.fail("El turno carece de un cierre confirmado.");
        await accountForPosShiftClose(tx, actor, { id: shift.id, branchId: shift.branchId, closedAt: shift.closedAt, difference: shift.difference.toNumber() });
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
    if (sale && await ctx.tx.operationalPosting.findFirst({ where: { key: `MOTO_SALE:${sale.id}`, postingRecordId: { not: null } } })) {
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
