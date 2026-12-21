import { canAccessBranch } from "@/server/auth/access";
import { getCurrentUserSession } from "@/server/auth/context";

export async function getPosPricingSupervisor(branchCode: string) {
  const session = await getCurrentUserSession();
  return session && ["ADMIN", "GERENTE"].includes(session.roleEnum) &&
    canAccessBranch(session.roleEnum, session.branchId, branchCode) ? session : null;
}
