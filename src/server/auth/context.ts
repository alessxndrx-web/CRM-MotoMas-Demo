import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  SESSION_COOKIE_NAME,
  isSessionVersionEnforced,
  verifySessionToken,
  type SessionPayload,
} from "@/server/auth/session";
import {
  GLOBAL_BRANCH_ID,
  toDemoSession,
  type UserRoleEnum,
} from "@/server/auth/roles";
import { getPrisma, isDatabaseConfigured } from "@/server/db/prisma";

/** PostgreSQL holds the current account status, session version and role. */
export async function getCurrentUserSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  const payload = await verifySessionToken(token);
  if (!payload) return null;
  if (!isDatabaseConfigured()) return process.env.NODE_ENV === "production" ? null : payload;

  try {
    const user = await getPrisma().user.findUnique({
      where: { id: payload.uid },
      select: {
        name: true,
        email: true,
        role: true,
        isActive: true,
        sessionVersion: true,
        branch: { select: { code: true, name: true } },
        commercialBranches:{where:{isActive:true},select:{code:true,name:true},orderBy:{code:"asc"}},
      },
    });

    if (!user || !user.isActive) return null;
    if (isSessionVersionEnforced() && user.sessionVersion !== (payload.sessionVersion ?? 0)) {
      return null;
    }

    if(user.role==="CALL_CENTER"){
      const choice=store.get("crm_branch")?.value
      user.branch=user.commercialBranches.find(b=>b.code===choice)??user.commercialBranches[0]??null
    }
    const refreshed = toDemoSession({
      userId: payload.uid,
      name: user.name,
      role: user.role as UserRoleEnum,
      branchCode: user.branch?.code ?? null,
    });

    return {
      ...payload,
      email: user.email,
      name: user.name,
      role: refreshed.role,
      roleEnum: user.role as UserRoleEnum,
      branchId: refreshed.branchId,
      // Patch CRM-INT1. El nombre sale de la fila, no de la lista fija de
      // `desiredBranches`: una sucursal creada o renombrada desde Configuración
      // se veía con su código crudo en la cabecera de todo el panel.
      branchName:
        user.branch && refreshed.branchId !== GLOBAL_BRANCH_ID
          ? user.branch.name
          : refreshed.branchName,
    };
  } catch {
    // Una cookie prueba identidad, pero puede contener un rol retirado o una
    // cuenta desactivada. Sin revalidación no se autoriza la petición; la cookie
    // se conserva para que el usuario pueda volver al recuperarse la conexión.
    return null;
  }
}

export async function requireAuth(): Promise<SessionPayload> {
  const session = await getCurrentUserSession();
  if (!session) redirect("/login");
  return session;
}

export async function requireRole(
  roles: UserRoleEnum[],
): Promise<SessionPayload> {
  const session = await requireAuth();
  if (!roles.includes(session.roleEnum)) {
    redirect("/panel");
  }
  return session;
}
