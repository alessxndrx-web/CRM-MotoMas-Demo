import type { DemoSeller } from "@/data/operations/leads";
import type { OperationRole } from "@/features/operations/types";
import { demoInternalUsers } from "@/shared/development-identities";
import { desiredBranches, type DesiredBranchId } from "@/shared/operations-branches";

export { DEMO_ADMIN_BRANCH_ID, DEMO_ADMIN_BRANCH_NAME, demoInternalUsers, getInternalUserById } from "@/shared/development-identities";
export { getDefaultRouteForSession } from "@/shared/operations-home";

export const operationRoles: OperationRole[] = [
  "Vendedor",
  "Líder de Ventas",
  "Gerente",
  "Administrador",
  "Contador",
  "Cajero",
  "Marketing",
  "Soporte Técnico",
];

export const demoSellerNames = demoInternalUsers
  .filter((user) => user.role === "Vendedor")
  .map((user) => user.userName) as DemoSeller[];

export function getUsersByRole(role: OperationRole) {
  return demoInternalUsers.filter((user) => user.role === role);
}

export function getUsersByRoleAndBranch(
  role: OperationRole,
  branchId: DesiredBranchId,
) {
  return demoInternalUsers.filter(
    (user) => user.role === role && user.branchId === branchId,
  );
}

export function getSellersForBranch(branchId: DesiredBranchId) {
  return getUsersByRoleAndBranch("Vendedor", branchId).map(
    (user) => user.userName,
  ) as DemoSeller[];
}

export function getBranchesWithUsers(role: OperationRole) {
  const users = getUsersByRole(role);
  const userBranchIds = new Set(users.map((user) => user.branchId));

  return desiredBranches.filter((branch) => userBranchIds.has(branch.id));
}
