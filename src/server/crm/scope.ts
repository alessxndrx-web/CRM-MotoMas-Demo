import type { Prisma } from "@prisma/client";
import type { CrmScope } from "@/server/auth/access";

type Personal = Extract<CrmScope, { level: "personal" }>;

function callCenterBranch(s: Personal): Prisma.BranchWhereInput {
  return {
    code: s.branchCode ?? "",
    isActive: true,
    operators: { some: { id: s.userId, isActive: true, role: "CALL_CENTER" } },
  };
}
// An explicit current assignment always wins over authorship and old files.
function responsibility(userId: string): Prisma.LeadWhereInput {
  return {
    OR: [
      { assignedSellerId: userId },
      { assignedSellerId: null, createdById: userId },
    ],
  };
}
function current(s: Personal): Prisma.CustomerWhereInput {
  return {
    branch: { code: s.branchCode ?? "", isActive: true },
    archivedAt: null,
    OR: [
      { assignedSellerId: s.userId },
      { assignedSellerId: null, assignedAt: null },
    ],
  };
}
export function personalCustomer(s: Personal): Prisma.CustomerWhereInput {
  if (s.createdOnly) return { branch: callCenterBranch(s), archivedAt: null, createdById: s.userId };
  const branch = { code: s.branchCode ?? "", isActive: true };
  return {
    AND: [
      current(s),
      {
        OR: [
          { assignedSellerId: s.userId },
          { deskOwnerId: s.userId, deskClosed: false },
          {
            leads: {
              some: { branch, archivedAt: null, ...responsibility(s.userId) },
            },
          },
          {
            customerFiles: {
              some: {
                branch,
                sellerId: s.userId,
                status: { in: ["ABIERTO", "EN_PROCESO"] },
              },
            },
          },
        ],
      },
    ],
  };
}
export function personalLead(s: Personal): Prisma.LeadWhereInput {
  if (s.createdOnly) return {
    branch: callCenterBranch(s),
    archivedAt: null,
    createdById: s.userId,
    OR: [{ customerId: null }, { customer: { is: personalCustomer(s) } }],
  };
  return {
    branch: { code: s.branchCode ?? "", isActive: true },
    archivedAt: null,
    ...responsibility(s.userId),
    AND: [{ OR: [{ customerId: null }, { customer: { is: current(s) } }] }],
  };
}
export function personalFile(s: Personal): Prisma.CustomerFileWhereInput {
  if (s.createdOnly) return {
    branch: callCenterBranch(s),
    customer: { is: personalCustomer(s) },
    createdById: s.userId,
  };
  return {
    branch: { code: s.branchCode ?? "", isActive: true },
    customer: { is: current(s) },
    OR: [
      { sellerId: s.userId },
      {
        sellerId: null,
        OR: [
          { customer: { is: { assignedSellerId: s.userId } } },
          { lead: { is: personalLead(s) } },
        ],
      },
    ],
  };
}

export function authoredLeadMessages(scope: CrmScope): Prisma.WhatsAppMessageWhereInput {
  if (scope.level !== "personal" || !scope.createdOnly) return {};
  return { OR: [{ leadId: null }, { lead: { is: personalLead(scope) } }] };
}
export function personalActivity(s: Personal): Prisma.ActivityWhereInput {
  const file = { customerFile: { is: personalFile(s) } };
  const lead = { lead: { is: personalLead(s) } };
  if (s.createdOnly) {
    const customer = { customer: { is: personalCustomer(s) } };
    return {
      branch: callCenterBranch(s),
      AND: [
        { OR: [{ customerId: null }, customer] },
        { OR: [{ customerFileId: null }, file] },
        { OR: [{ leadId: null }, lead] },
      ],
      OR: [customer, file, lead, { userId: s.userId }],
    };
  }
  return {
    branch: { code: s.branchCode ?? "", isActive: true },
    AND: [
      { OR: [{ customerId: null }, { customer: { is: personalCustomer(s) } }] },
      { OR: [{ customerFileId: null }, file] },
    ],
    OR: [
      { userId: s.userId, status: "PENDIENTE" },
      {
        AND: [
          { OR: [{ leadId: null }, lead] },
          {
            OR: [
              { userId: s.userId },
              file,
              lead,
              { customer: { is: { assignedSellerId: s.userId } } },
            ],
          },
        ],
      },
    ],
  };
}
