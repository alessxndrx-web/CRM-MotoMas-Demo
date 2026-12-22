import type { Prisma } from "@prisma/client";
import { canManageSales, getCrmScopeForUser } from "@/server/auth/access";
import type { SessionPayload } from "@/server/auth/session";
import { personalFile } from "@/server/crm/scope";
import { getPrisma } from "@/server/db/prisma";
import { liveTransfer, uncommittedMotorcycle } from "@/server/inventory/unit-lock";

export function billingFileScope(session: SessionPayload): Prisma.CustomerFileWhereInput {
  const scope = getCrmScopeForUser(session.roleEnum, session.branchId, session.uid);
  if (scope.level === "global") return {};
  if (scope.level === "personal") return personalFile(scope);
  return { branch: { code: scope.branchCode, isActive: true } };
}

export const billableUnit = {
  ...uncommittedMotorcycle,
  company: { not: null },
  transferOrders: { none: liveTransfer },
} satisfies Prisma.MotorcycleUnitWhereInput;

export async function getCustomerBilling(session: SessionPayload, customerId: string) {
  if (!canManageSales(session.roleEnum)) return null;
  const db = getPrisma();
  const fileScope = billingFileScope(session);
  const where = { AND: [fileScope, { customerId }] } satisfies Prisma.CustomerFileWhereInput;
  const [customer, files, requests] = await Promise.all([
    db.customer.findUnique({ where: { id: customerId, archivedAt: null }, select: { branchId: true } }),
    db.customerFile.findMany({
      where: { AND: [where, { status: { in: ["ABIERTO", "EN_PROCESO"] } }] },
      select: { id: true, fileNumber: true, branchId: true }, orderBy: { createdAt: "desc" }, take: 50,
    }),
    db.motorcycleBillingRequest.findMany({
      where: { file: where }, orderBy: { createdAt: "desc" }, take: 15,
      select: { id: true, reference: true, status: true, company: true, unit: { select: { chassisNumber: true } } },
    }),
  ]);
  const currentFiles = files.filter((file) => file.branchId === customer?.branchId);
  const units = currentFiles.length && customer?.branchId ? await db.motorcycleUnit.findMany({
    where: { ...billableUnit, branchId: customer.branchId, billingRequests: { none: { activeUnitId: { not: null } } } },
    select: { id: true, chassisNumber: true, name: true, company: true, inventoryCompany: true },
    orderBy: [{ name: "asc" }, { chassisNumber: "asc" }], take: 300,
  }) : [];
  return { files: currentFiles, units, requests };
}

export async function listMotorcycleBillingQueue(branchCode: string | null) {
  return getPrisma().motorcycleBillingRequest.findMany({
    where: {
      status: { in: ["PENDING", "DRAFT", "PROVISIONAL", "ISSUED"] },
      ...(branchCode ? { branch: { code: branchCode } } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50,
    include: {
      file: { select: { fileNumber: true, customer: { select: { name: true } } } },
      unit: { select: { name: true, chassisNumber: true } },
      branch: { select: { name: true, code: true } },
      cashDocument: { select: { id: true, documentNumber: true } },
    },
  });
}
