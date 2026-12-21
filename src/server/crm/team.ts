"use server";
import { createHash } from "node:crypto";
import { getCurrentUserSession } from "@/server/auth/context";
import {
  userRoleEnums,
  type UserRoleEnum,
  isGlobalRole,
} from "@/server/auth/roles";
import { getPrisma } from "@/server/db/prisma";
import { revalidatePath } from "next/cache";

export type TeamResult = {
  error?: string;
  done?: string;
  token?: string;
  rows?: {
    id: string;
    name: string;
    status: string;
    files: number;
    tasks: number;
    leads: number;
  }[];
  conversations?: number;
  unlinked?: number;
};
export async function planTeam(d: FormData, confirm = ""): Promise<TeamResult> {
  const s = await getCurrentUserSession();
  if (s?.roleEnum !== "ADMIN") return { error: "Solo administración." };
  const value = (k: string) => String(d.get(k) ?? "").trim();
  const id = value("id"),
    role = value("role") as UserRoleEnum,
    name = value("name"),
    department = value("department") || null;
  const branchId = isGlobalRole(role) ? null : value("branch") || null;
  const isActive = d.has("active"),
    move = d.has("move"),
    reason = value("reason");
  const grants =
    role === "CALL_CENTER"
      ? [...new Set(d.getAll("grants").map(String))].sort()
      : [];
  if (
    !name ||
    name.length > 120 ||
    !userRoleEnums.includes(role) ||
    reason.length < 5 ||
    reason.length > 300 ||
    (department?.length ?? 0) > 100 ||
    (!branchId && !isGlobalRole(role) && role !== "CALL_CENTER")
  )
    return {
      error: "Revisa nombre, rol, sucursal y motivo (5–300 caracteres).",
    };
  if (id === s.uid)
    return { error: "Otro administrador debe modificar tu cuenta." };
  try {
    const result = await getPrisma().$transaction(
      async (tx) => {
        const actor = await tx.user.findFirst({
          where: { id: s.uid, isActive: true, role: "ADMIN" },
        });
        if (!actor) throw Error("AUTH");
        const u = await tx.user.findUniqueOrThrow({
          where: { id },
          include: { commercialBranches: { select: { id: true } } },
        });
        const ids = [...new Set([...grants, ...(branchId ? [branchId] : [])])];
        if (
          (await tx.branch.count({
            where: { id: { in: ids }, isActive: true },
          })) !== ids.length
        )
          return { error: "Sucursal no disponible." };
        if (
          u.role === "ADMIN" &&
          u.isActive &&
          (!isActive || role !== "ADMIN") &&
          (await tx.user.count({ where: { isActive: true, role: "ADMIN" } })) <
            2
        )
          return { error: "Se requiere un administrador activo." };
        const moving = branchId !== u.branchId;
        const customers = await tx.customer.findMany({
          where: { assignedSellerId: id, archivedAt: null },
          orderBy: { id: "asc" },
          select: {
            id: true,
            name: true,
            updatedAt: true,
            branchId: true,
            deskOwnerId: true,
            reservations: {
              where: { status: { in: ["PENDIENTE_PAGO", "ACTIVA"] } },
              select: { id: true },
            },
            creditApplications: {
              where: { status: { notIn: ["RECHAZADO", "CANCELADO"] } },
              select: { id: true },
            },
            customerFiles: {
              where: { status: { in: ["ABIERTO", "EN_PROCESO"] } },
              select: {
                id: true,
                sellerId: true,
                branchId: true,
                updatedAt: true,
              },
            },
            leads: {
              where: { archivedAt: null, status: { not: "DESCARTADO" } },
              select: {
                id: true,
                assignedSellerId: true,
                branchId: true,
                updatedAt: true,
              },
            },
            activities: {
              where: { status: "PENDIENTE" },
              select: {
                id: true,
                userId: true,
                branchId: true,
                updatedAt: true,
              },
            },
          },
        });
        const open = await tx.customer.findMany({
          where: { deskOwnerId: id, deskClosed: false },
          select: { id: true, branchId: true, updatedAt: true },
          orderBy: { id: "asc" },
        });
        const conversations = open.length;
        const unlinked = await tx.lead.count({
          where: {
            assignedSellerId: id,
            customerId: null,
            status: { not: "DESCARTADO" },
            archivedAt: null,
          },
        });
        const excluded = d.getAll("exclude").map(String).sort();
        const rows = customers.map((c) => {
          const conflict =
            c.branchId !== u.branchId ||
            c.reservations.length ||
            c.creditApplications.length ||
            c.customerFiles.some(
              (f) =>
                f.branchId !== u.branchId || (f.sellerId && f.sellerId !== id),
            ) ||
            c.activities.some(
              (a) => a.branchId !== u.branchId || (a.userId && a.userId !== id),
            ) ||
            c.leads.some(
              (l) =>
                l.branchId !== u.branchId ||
                (l.assignedSellerId && l.assignedSellerId !== id),
            ) ||
            (c.deskOwnerId && c.deskOwnerId !== id);
          const status =
            !moving || !move || excluded.includes(c.id)
              ? "Excluido"
              : conflict
                ? "Conflicto"
                : "Trasladar";
          return {
            id: c.id,
            name: c.name,
            status,
            files: c.customerFiles.length,
            tasks: c.activities.length,
            leads: c.leads.length,
          };
        });
        const change = {
          id,
          role,
          branchId,
          name,
          department,
          isActive,
          grants,
          move,
          reason,
          excluded,
        };
        const token = createHash("sha256")
          .update(
            JSON.stringify({
              change,
              actor: s.uid,
              version: u.updatedAt,
              customers,
              open,
              unlinked,
            }),
          )
          .digest("hex");
        const preview = { token, rows, conversations, unlinked };
        if (!confirm) return preview;
        if (confirm !== token)
          return {
            error: "La selección o la cartera cambió. Repite la vista previa.",
          };
        if (
          moving &&
          move &&
          customers.length &&
          (!isActive ||
            !branchId ||
            !["VENDEDOR", "LIDER_VENTAS"].includes(role))
        )
          return {
            error: "Para mover cartera el destino requiere un vendedor activo.",
          };
        if (moving && rows.some((r) => r.status === "Conflicto"))
          return { error: "Excluye o resuelve los conflictos." };
        const movingIds = new Set(
          rows.filter((row) => row.status === "Trasladar").map((row) => row.id),
        );
        const orphan = open.some((c) => {
          if (!isActive) return true;
          if (role === "ADMIN") return false;
          if (role === "CALL_CENTER") return !grants.includes(c.branchId);
          return (
            !["VENDEDOR", "LIDER_VENTAS", "GERENTE"].includes(role) ||
            (c.branchId !== branchId && !movingIds.has(c.id))
          );
        });
        if (orphan)
          return {
            error:
              "Transfiere primero las atenciones que quedarían fuera de alcance.",
          };
        await tx.user.update({
          where: { id, updatedAt: u.updatedAt },
          data: {
            name,
            role,
            department,
            branchId,
            isActive,
            commercialBranches: { set: grants.map((id) => ({ id })) },
          },
        });
        const batch = crypto.randomUUID();
        const affected = customers.filter(
          (_, i) => rows[i].status === "Trasladar",
        );
        if (branchId && affected.length) {
          const data = { branchId };
          const keys = affected.map((c) => c.id);
          await tx.customer.updateMany({ where: { id: { in: keys } }, data });
          await tx.lead.updateMany({
            where: {
              id: { in: affected.flatMap((c) => c.leads.map((l) => l.id)) },
            },
            data,
          });
          await tx.customerFile.updateMany({
            where: {
              id: {
                in: affected.flatMap((c) => c.customerFiles.map((f) => f.id)),
              },
            },
            data,
          });
          await tx.activity.updateMany({
            where: {
              id: {
                in: affected.flatMap((c) => c.activities.map((a) => a.id)),
              },
            },
            data,
          });
          await tx.userAuditLog.createMany({
            data: keys.map((targetId) => ({
              actorUserId: s.uid,
              action: "PORTFOLIO_MOVED",
              targetType: "Customer",
              targetId,
              description: JSON.stringify({
                batch,
                from: u.branchId,
                to: branchId,
              }),
            })),
          });
        }
        await tx.userAuditLog.create({
          data: {
            actorUserId: s.uid,
            targetType: "User",
            targetId: id,
            action: "TEAM_CHANGED",
            description: JSON.stringify({
              batch,
              from: {
                role: u.role,
                branch: u.branchId,
                active: u.isActive,
                department: u.department,
                grants: u.commercialBranches,
              },
              change,
              moved: affected.length,
            }),
          },
        });
        return {
          done:
            "Guardado. Clientes trasladados: " +
            affected.length +
            " de " +
            customers.length,
        };
      },
      { isolationLevel: "Serializable", timeout: 15000 },
    );
    if ("done" in result) revalidatePath("/panel", "layout");
    return result;
  } catch {
    return {
      error: "Cambio no aplicado. Revisa la cuenta y repite la vista previa.",
    };
  }
}
