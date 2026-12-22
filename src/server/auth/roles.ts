import { desiredBranches } from "@/shared/operations-branches";
import type {
  DemoSession,
  OperationBranchId,
  OperationRole,
} from "@/features/operations/types";

/**
 * Role and branch mapping between the production database representation
 * (English enum, cuid branch ids) and the internal operations session shape
 * (Spanish role, branch slug) that every existing panel already understands.
 */

export type UserRoleEnum =
  | "ADMIN"
  | "GERENTE"
  | "LIDER_VENTAS"
  | "VENDEDOR"
  | "CALL_CENTER"
  | "CAJERO"
  | "CONTADOR"
  | "MARKETING"
  | "INVENTARIANTE"
  | "SOPORTE_TECNICO";

export const userRoleEnums: UserRoleEnum[] = [
  "ADMIN",
  "GERENTE",
  "LIDER_VENTAS",
  "VENDEDOR",
  "CALL_CENTER",
  "CAJERO",
  "CONTADOR",
  "MARKETING",
  "INVENTARIANTE",
  "SOPORTE_TECNICO",
];

export const roleEnumToSpanish: Record<UserRoleEnum, OperationRole> = {
  ADMIN: "Administrador",
  GERENTE: "Gerente",
  LIDER_VENTAS: "Líder de Ventas",
  VENDEDOR: "Vendedor",
  CALL_CENTER: "Vendedor Call Center",
  CAJERO: "Cajero",
  CONTADOR: "Contador",
  MARKETING: "Marketing",
  INVENTARIANTE: "Inventariante",
  SOPORTE_TECNICO: "Soporte Técnico",
};

export const spanishToRoleEnum: Record<OperationRole, UserRoleEnum> = {
  Administrador: "ADMIN",
  Gerente: "GERENTE",
  "Líder de Ventas": "LIDER_VENTAS",
  Vendedor: "VENDEDOR",
  "Vendedor Call Center": "CALL_CENTER",
  Cajero: "CAJERO",
  Contador: "CONTADOR",
  Marketing: "MARKETING",
  Inventariante: "INVENTARIANTE",
  "Soporte Técnico": "SOPORTE_TECNICO",
};

export const GLOBAL_BRANCH_ID: OperationBranchId = "all";
export const GLOBAL_BRANCH_NAME = "Todas las sucursales";
// Internal fail-closed sentinel for a non-global user without a branch. It is
// deliberately not a real OperationBranchId and cannot resolve to branch data.
export const UNASSIGNED_BRANCH_ID = "" as OperationBranchId;
export const UNASSIGNED_BRANCH_NAME = "Sin sucursal asignada";

/** Roles without a home branch. Call Center reads globally but keeps its branch. */
export function isGlobalRole(role: UserRoleEnum) {
  return role === "ADMIN" || role === "CONTADOR";
}

export function branchNameForCode(code: string | null | undefined): string {
  if (!code) return GLOBAL_BRANCH_NAME;
  return desiredBranches.find((branch) => branch.id === code)?.name ?? code;
}

/**
 * Build the internal {@link DemoSession} shape from database-facing values so
 * the existing localStorage-based panels keep working unchanged.
 */
export function toDemoSession(input: {
  userId: string;
  name: string;
  role: UserRoleEnum;
  branchCode: string | null;
}): DemoSession {
  const global = isGlobalRole(input.role);
  const branchId = global
    ? GLOBAL_BRANCH_ID
    : ((input.branchCode ?? UNASSIGNED_BRANCH_ID) as OperationBranchId);
  const branchName = global
    ? GLOBAL_BRANCH_NAME
    : input.branchCode
      ? branchNameForCode(input.branchCode)
      : UNASSIGNED_BRANCH_NAME;
  return {
    userId: input.userId,
    userName: input.name,
    role: roleEnumToSpanish[input.role],
    branchId,
    branchName,
  };
}
