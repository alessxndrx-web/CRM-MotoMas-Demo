import {
  canManageReservations, canManageSales, canOperateExpedientes, getOperationsScopeForUser,
} from "@/server/auth/access";
import { getCurrentUserSession } from "@/server/auth/context";
import { GLOBAL_BRANCH_ID } from "@/server/auth/roles";
import { getPrisma, isDatabaseConfigured } from "@/server/db/prisma";
import { getQuoteForFile } from "@/server/expedientes/queries";
import { MAX_PRINT_FIELDS, printResponse } from "@/server/finance/print/document";
import { reservationStatusLabels } from "@/server/operations/shared";

function formatDate(date: Date | string | null) {
  return date ? new Date(date).toISOString().slice(0, 10) : "—";
}

export async function printOperation(request: Request, kind: string, id: string) {
  const session = await getCurrentUserSession();
  if (!session || !isDatabaseConfigured()) return new Response("Acceso denegado", { status: 403, headers: { "Cache-Control": "no-store" } });
  const db = getPrisma();
  const branchCode = session.branchId === GLOBAL_BRANCH_ID ? null : session.branchId;
  const scope = getOperationsScopeForUser(session.roleEnum, branchCode, session.uid);
  const where = scope.level === "global" ? {} : {
    branch: { code: scope.branchCode ?? "" },
    ...(scope.level === "personal" ? { sellerId: scope.userId } : {}),
  };
  const notFound = () => new Response("Documento no encontrado", { status: 404, headers: { "Cache-Control": "no-store" } });

  if (kind === "quote" && canOperateExpedientes(session.roleEnum)) {
    const quote = await getQuoteForFile(scope, id);
    if (!quote) return notFound();
    const money = (amount: number | null) => amount === null ? "—" : `${amount.toFixed(2)} ${quote.currency ?? ""}`;
    return printResponse(request, {
      title: "Cotización de motocicleta", reference: quote.quoteNumber ?? quote.fileNumber ?? quote.id,
      fields: [
        ["Cliente", quote.customerName ?? "—"], ["Expediente", quote.fileNumber ?? "—"], ["Sucursal", quote.branchName],
        ["Motocicleta", quote.motorcycleModel], ["Estado", quote.statusLabel], ["Precio cotizado", money(quote.price)],
        ["Prima cotizada", money(quote.downPayment)], ["Cuota estimada", money(quote.estimatedPayment)],
        ["Plazo", quote.termMonths === null ? "—" : `${quote.termMonths} meses`],
        ["Emisión", formatDate(quote.issuedAt)], ["Vencimiento", formatDate(quote.expiresAt)],
        ["Elaboró", quote.createdByName ?? "—"],
      ], note: quote.notes ?? undefined,
    });
  }
  if (kind === "reservation" && canManageReservations(session.roleEnum)) {
    const reservation = await db.reservation.findFirst({ where: { id, ...where }, include: {
      branch: { select: { name: true } }, customer: { select: { name: true } },
      motorcycleUnit: { select: { name: true, chassisNumber: true } },
      paymentProofs: { where: { status: "APROBADO" }, take: MAX_PRINT_FIELDS + 1,
        select: { amount: true, currency: true, reference: true } },
      paymentRequests: { where: { status: "PAGADA" }, take: MAX_PRINT_FIELDS + 1,
        select: { amount: true, currency: true, requestNumber: true } },
    } });
    if (!reservation) return notFound();
    const payments: [string, string][] = [
      ...reservation.paymentProofs.map((p): [string, string] => ["Comprobante verificado", `${p.amount?.toFixed(2) ?? "Importe sin confirmar"} ${p.currency ?? ""} · ${p.reference ?? "Sin referencia"}`]),
      ...reservation.paymentRequests.map((p): [string, string] => ["Pago en línea acreditado", `${p.amount.toFixed(2)} ${p.currency} · ${p.requestNumber}`]),
    ];
    return printResponse(request, {
      title: "Comprobante de reserva", reference: reservation.reservationNumber,
      fields: [["Cliente", reservation.customer.name], ["Sucursal", reservation.branch.name], ["Motocicleta", reservation.motorcycleUnit.name],
        ["VIN / chasis", reservation.motorcycleUnit.chassisNumber], ["Estado", reservationStatusLabels[reservation.status]],
        ["Fecha de confirmación", formatDate(reservation.confirmedAt)], ...payments],
      note: payments.length ? undefined : "Esta reserva todavía no tiene un pago acreditado.",
    });
  }
  if (kind === "delivery" && canManageSales(session.roleEnum)) {
    const sale = await db.sale.findFirst({ where: { id, status: "ENTREGADA", ...where }, include: {
      branch: { select: { name: true } }, customer: { select: { name: true } },
      motorcycleUnit: { select: { name: true, chassisNumber: true, engineNumber: true } },
      reservation: { select: { reservationNumber: true } }, customerFile: { select: { fileNumber: true } },
    } });
    if (!sale?.deliveredAt) return notFound();
    return printResponse(request, {
      title: "Acta de entrega de motocicleta", reference: sale.saleNumber,
      fields: [["Cliente", sale.customer.name], ["Sucursal", sale.branch.name], ["Entrega", formatDate(sale.deliveredAt)],
        ["Motocicleta", sale.motorcycleUnit.name], ["VIN / chasis", sale.motorcycleUnit.chassisNumber],
        ["Motor", sale.motorcycleUnit.engineNumber ?? "Sin registrar"], ["Expediente", sale.customerFile?.fileNumber ?? "—"],
        ["Reserva", sale.reservation?.reservationNumber ?? "—"], ["Firma de quien recibe", "__________________________"],
        ["Firma de quien entrega", "__________________________"]],
    });
  }
  return notFound();
}
