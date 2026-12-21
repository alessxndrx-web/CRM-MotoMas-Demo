import type { InternalUser } from "@/features/operations/types";

export const DEMO_ADMIN_BRANCH_ID = "all";
export const DEMO_ADMIN_BRANCH_NAME = "Todas las sucursales";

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

export function getInternalUserById(userId: string) {
  return demoInternalUsers.find((user) => user.userId === userId) ?? null;
}
