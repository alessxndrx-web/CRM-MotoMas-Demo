import {
  desiredBranches,
  type DesiredBranchId,
  type DemoSeller,
} from "@/data/operations/leads";
import type {
  DemoSession,
  InternalUser,
  OperationRole,
} from "@/features/operations/types";

export const DEMO_ADMIN_BRANCH_ID = "all";
export const DEMO_ADMIN_BRANCH_NAME = "Todas las sucursales";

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

export const demoInternalUsers: InternalUser[] = [
  {
    role: "Vendedor",
    userId: "seller-roberto",
    userName: "Roberto",
    branchId: "central",
    branchName: "Central",
  },
  {
    role: "Vendedor",
    userId: "seller-maria",
    userName: "María",
    branchId: "ciudad-sandino",
    branchName: "Ciudad Sandino",
  },
  {
    role: "Vendedor",
    userId: "seller-jose",
    userName: "José",
    branchId: "masaya",
    branchName: "Masaya",
  },
  {
    // Patch CRM-QA1. Identidad de desarrollo del rol Lider de ventas, en la
    // misma sucursal que Roberto para que la supervision tenga a quien
    // supervisar sin inventar datos.
    role: "Líder de Ventas",
    userId: "lead-central",
    userName: "Líder Central",
    branchId: "central",
    branchName: "Central",
  },
  {
    role: "Gerente",
    userId: "manager-central",
    userName: "Gerente Central",
    branchId: "central",
    branchName: "Central",
  },
  {
    role: "Gerente",
    userId: "manager-ciudad-sandino",
    userName: "Gerente Ciudad Sandino",
    branchId: "ciudad-sandino",
    branchName: "Ciudad Sandino",
  },
  {
    role: "Gerente",
    userId: "manager-masaya",
    userName: "Gerente Masaya",
    branchId: "masaya",
    branchName: "Masaya",
  },
  {
    role: "Administrador",
    userId: "admin-general",
    userName: "Administrador General",
    branchId: DEMO_ADMIN_BRANCH_ID,
    branchName: DEMO_ADMIN_BRANCH_NAME,
  },
  {
    role: "Contador",
    userId: "accountant-general",
    userName: "Contador General",
    branchId: DEMO_ADMIN_BRANCH_ID,
    branchName: DEMO_ADMIN_BRANCH_NAME,
  },
  {
    role: "Cajero",
    userId: "cashier-central",
    userName: "Cajero Central",
    branchId: "central",
    branchName: "Central",
  },
  {
    role: "Cajero",
    userId: "cashier-ciudad-sandino",
    userName: "Cajero Ciudad Sandino",
    branchId: "ciudad-sandino",
    branchName: "Ciudad Sandino",
  },
  {
    role: "Cajero",
    userId: "cashier-masaya",
    userName: "Cajero Masaya",
    branchId: "masaya",
    branchName: "Masaya",
  },
];

export const demoSellerNames = demoInternalUsers
  .filter((user) => user.role === "Vendedor")
  .map((user) => user.userName) as DemoSeller[];

export function getInternalUserById(userId: string) {
  return demoInternalUsers.find((user) => user.userId === userId) ?? null;
}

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

export function getDefaultRouteForSession(session: DemoSession) {
  if (session.role === "Vendedor Call Center") return "/panel/clientes/atencion";
  if (session.role === "Marketing") return "/panel/marketing";
  if (session.role === "Soporte Técnico") return "/panel/soporte";
  if (session.role === "Contador") return "/panel/contabilidad";
  if (session.role === "Cajero") return "/panel/caja";
  if (session.role === "Administrador") return "/panel/dashboard";
  if (session.role === "Vendedor") return "/panel/clientes/atencion";
  // Patch CRM-QA1. El Líder de ventas arranca en su panel, como el vendedor y
  // el administrador: lo primero que necesita ver es el estado de su equipo.
  if (session.role === "Líder de Ventas") return "/panel/dashboard";
  return "/panel/clientes/atencion";
}
