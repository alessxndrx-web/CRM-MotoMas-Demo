import { canAccessCaja, canManageSales } from "@/server/auth/access";
import { getCurrentUserSession } from "@/server/auth/context";
import { billingFileScope } from "@/server/billing-requests/queries";
import { getPrisma } from "@/server/db/prisma";
import { printResponse } from "@/server/finance/print/document";

export async function printGmMotorcycleProvisional(request: Request, id: string) {
  const session = await getCurrentUserSession();
  const headers = { "Cache-Control": "private, no-store" };
  if (!session || (!canAccessCaja(session.roleEnum) && !canManageSales(session.roleEnum))) {
    return new Response("Acceso denegado.", { status: 403, headers });
  }
  const scope = canAccessCaja(session.roleEnum)
    ? (session.roleEnum === "ADMIN" ? {} : { branch: { code: session.branchId } })
    : { file: billingFileScope(session) };
  const record = await getPrisma().motorcycleBillingRequest.findFirst({
    where: { ...scope, id, status: "PROVISIONAL", company: "GM_MOTOS" },
    select: {
      reference: true,
      processedAt: true,
      gifts: true,
      branch: { select: { name: true } },
      file: { select: { customer: { select: { name: true } }, fileNumber: true } },
      unit: { select: { name: true, chassisNumber: true, engineNumber: true } },
    },
  });
  if (!record?.processedAt) return new Response("Constancia no disponible.", { status: 404, headers });
  const date = new Intl.DateTimeFormat("es-NI", { dateStyle: "long", timeZone: "America/Managua" });
  return printResponse(request, {
    title: "Constancia provisional de motocicleta",
    reference: record.reference,
    fields: [
      ["Empresa de origen", "GM Motos"],
      ["Factura original", "Pendiente de GM Motos"],
      ["Cliente", record.file.customer.name],
      ["Expediente", record.file.fileNumber],
      ["Sucursal", record.branch.name],
      ["Motocicleta", record.unit.name],
      ["VIN / chasis", record.unit.chassisNumber],
      ["Motor", record.unit.engineNumber ?? "Sin registrar"],
      ["Fecha de emisión", date.format(record.processedAt)],
      ["Regalías acordadas", record.gifts.join(", ") || "Ninguna"],
    ],
    note: "Constancia comercial provisional. La autorización de circulación y la documentación vehicular se tramitan ante la autoridad correspondiente.",
  });
}
