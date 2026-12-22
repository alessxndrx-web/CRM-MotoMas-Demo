"use server";

import { randomUUID } from "node:crypto";
import { canManageSales, canOperateCaja } from "@/server/auth/access";
import { getCurrentUserSession } from "@/server/auth/context";
import { billableUnit, billingFileScope } from "@/server/billing-requests/queries";
import { billingGifts } from "@/server/billing-requests/shared";
import { runFinancialTransaction } from "@/server/finance/transaction";
import { lockUnit } from "@/server/inventory/unit-lock";

export async function submitMotorcycleBilling(form: FormData) {
  if (process.env.ENABLE_MOTORCYCLE_BILLING_REQUESTS !== "true") return { ok: false as const, error: "La facturación desde expedientes está desactivada." };
  const session = await getCurrentUserSession();
  if (!session || !canManageSales(session.roleEnum)) return { ok: false as const, error: "Sin permiso para solicitar facturación." };
  const fileId = String(form.get("fileId") ?? "");
  const unitId = String(form.get("unitId") ?? "");
  const notes = String(form.get("notes") ?? "").trim();
  const submitted = form.getAll("gifts");
  const gifts = billingGifts.filter((gift) => submitted.includes(gift));
  if (!fileId || !unitId || notes.length > 500 || gifts.length !== submitted.length) {
    return { ok: false as const, error: "Revisa el expediente, la moto y las regalías." };
  }
  return runFinancialTransaction({
    actor: { userId: session.uid, role: session.roleEnum },
    revalidate: ["/panel/caja/facturacion", "/panel/clientes"],
    errorMessage: "No se pudo crear la solicitud de facturación.",
    run: async (ctx) => {
      await lockUnit(ctx.tx, unitId);
      const file = await ctx.tx.customerFile.findFirst({
        where: { AND: [billingFileScope(session), { id: fileId, status: { in: ["ABIERTO", "EN_PROCESO"] }, customer: { archivedAt: null } }] },
        select: { id: true, branchId: true, customer: { select: { branchId: true } } },
      });
      if (!file || file.customer.branchId !== file.branchId) return ctx.fail("Expediente fuera de alcance o de la sucursal actual del cliente.");
      const existing = await ctx.tx.motorcycleBillingRequest.findUnique({ where: { activeUnitId: unitId } });
      if (existing) {
        if (existing.fileId === file.id && existing.notes === (notes || null) &&
            existing.gifts.join(",") === gifts.join(",")) return { reference: existing.reference };
        return ctx.fail("La moto ya tiene una solicitud de facturación vigente.");
      }
      const unit = await ctx.tx.motorcycleUnit.findFirst({
        where: { ...billableUnit, id: unitId, branchId: file.branchId },
        select: { id: true, company: true },
      });
      if (!unit?.company) return ctx.fail("Selecciona una moto libre de la sucursal con empresa de origen identificada.");
      const request = await ctx.tx.motorcycleBillingRequest.create({
        data: {
          reference: "SOL-" + randomUUID().toUpperCase(),
          fileId: file.id, unitId, branchId: file.branchId, activeUnitId: unitId,
          company: unit.company, requestedById: session.uid, gifts, notes: notes || null,
        },
        select: { id: true, reference: true },
      });
      await ctx.tx.userAuditLog.create({ data: {
        actorUserId: session.uid, action: "MOTO_BILLING_REQUESTED",
        targetType: "MotorcycleBillingRequest", targetId: request.id,
      } });
      return { reference: request.reference };
    },
  });
}

export async function resolveMotorcycleBilling(requestId: string, operation: "provisional" | "cancel") {
  if (process.env.ENABLE_MOTORCYCLE_BILLING_REQUESTS !== "true") return { ok: false as const, error: "La facturación desde expedientes está desactivada." };
  const session = await getCurrentUserSession();
  if (!session || !canOperateCaja(session.roleEnum)) return { ok: false as const, error: "Sin permiso de Caja." };
  if (operation !== "provisional" && operation !== "cancel") return { ok: false as const, error: "Operación no válida." };
  return runFinancialTransaction({
    actor: { userId: session.uid, role: session.roleEnum },
    revalidate: ["/panel/caja/facturacion", "/panel/clientes"],
    errorMessage: "No fue posible procesar la solicitud.",
    run: async (ctx) => {
      const request = await ctx.tx.motorcycleBillingRequest.findFirst({
        where: { id: requestId, branch: { isActive: true, ...(session.roleEnum === "ADMIN" ? {} : { code: session.branchId }) } },
        include: { file: { select: { branchId: true, customer: { select: { branchId: true, archivedAt: true } } } } },
      });
      if (!request) return ctx.fail("Solicitud fuera de alcance.");
      if (operation === "provisional" && request.status === "PROVISIONAL") return;
      if (operation === "cancel" && request.status === "CANCELLED") return;
      if (request.status !== "PENDING") return ctx.fail("La solicitud ya se procesó o tiene un borrador en Caja.");
      if (operation === "provisional") {
        if (request.company !== "GM_MOTOS") return ctx.fail("La constancia provisional corresponde a motos de GM Motos.");
        await lockUnit(ctx.tx, request.unitId);
        const eligible = await ctx.tx.motorcycleUnit.findFirst({
          where: { ...billableUnit, id: request.unitId, branchId: request.branchId, company: "GM_MOTOS" },
          select: { id: true },
        });
        if (!eligible || request.file.branchId !== request.branchId || request.file.customer.branchId !== request.branchId ||
            request.file.customer.archivedAt) return ctx.fail("Cambió la disponibilidad de la moto o la sede del expediente.");
      }
      const changed = await ctx.tx.motorcycleBillingRequest.updateMany({
        where: { id: request.id, status: "PENDING" },
        data: operation === "cancel"
          ? { status: "CANCELLED", activeUnitId: null }
          : { status: "PROVISIONAL", processedAt: new Date() },
      });
      if (!changed.count) return ctx.fail("La solicitud cambió. Actualiza la página.");
      await ctx.tx.userAuditLog.create({ data: {
        actorUserId: session.uid,
        action: operation === "cancel" ? "MOTO_BILLING_CANCELLED" : "MOTO_BILLING_PROVISIONAL",
        targetType: "MotorcycleBillingRequest", targetId: request.id,
      } });
    },
  });
}
