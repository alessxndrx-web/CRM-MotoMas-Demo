import { getPrisma } from "@/server/db/prisma";
import { initialFile } from "@/server/crm/initial";
import { lockIdentity } from "@/server/crm/identity";
import {
  nationalPhone,
  normalizePhone,
  normalizeCedula,
  isValidCedula,
} from "@/server/crm/shared";
import { validId, formatId } from "@/server/crm/commercial";

const key = (phone: string) => nationalPhone(phone) ?? normalizePhone(phone);
const phase = {
  NUEVO_LEAD: "Nuevo",
  ASIGNADO: "Nuevo",
  CONTACTADO: "Contactado",
  INTERESADO: "Interesado",
  EXPEDIENTE: "En seguimiento",
  DESCARTADO: "No interesado",
};
export async function migrateIntake(
  actorUserId: string,
  mode: "preview" | "rehearse" | "apply",
  branchId: string,
  afterId = "",
) {
  if (!branchId || !["preview", "rehearse", "apply"].includes(mode))
    throw Error("BRANCH_OR_MODE");
  const db = getPrisma();
  const rollback = new Error("ROLLBACK");
  const report = {
    mode,
    scanned: 0,
    existing: 0,
    ready: 0,
    created: 0,
    messages: 0,
    activities: 0,
    rolledBack: false,
    next: "",
    conflicts: [] as { leadId: string; reason: string }[],
  };
  try {
    await db.$transaction(
      async (tx) => {
        await tx.user.findFirstOrThrow({
          where: { id: actorUserId, isActive: true, role: "ADMIN" },
        });
        await tx.branch.findFirstOrThrow({
          where: { id: branchId, isActive: true },
        });
        const totals = async () => ({
          customers: await tx.customer.count({ where: { branchId } }),
          files: await tx.customerFile.count({ where: { branchId } }),
          linked: await tx.lead.count({
            where: { branchId, customerId: { not: null } },
          }),
          messages: await tx.whatsAppMessage.count(),
          activities: await tx.activity.count({ where: { branchId } }),
          sales: await tx.sale.count({ where: { branchId } }),
        });
        const before = await totals();
        report.existing = before.linked;
        const batch = await tx.lead.findMany({
          where: {
            branchId,
            customerId: null,
            archivedAt: null,
            status: { not: "DESCARTADO" },
            id: { gt: afterId },
          },
          take: 51,
          orderBy: { id: "asc" },
          include: {
            assignedSeller: {
              select: { role: true, isActive: true, branchId: true },
            },
            _count: {
              select: {
                customerFiles: true,
                paymentRequests: true,
                attributedPosSales: true,
              },
            },
            activities: {
              select: {
                customerId: true,
                branchId: true,
                customerFileId: true,
              },
            },
            whatsappMessages: { select: { customerId: true, phone: true } },
          },
        });
        if (batch.length > 50) {
          batch.pop();
          report.next = batch[49].id;
        }
        report.scanned = batch.length;
        // Match across branches, including archived records. Never select one winner in a collision.
        const hits = new Map<string, Set<string>>();
        function record(id: string, phone: string, doc: string | null) {
          for (const k of [
            "p" + key(phone),
            doc ? "d" + normalizeCedula(doc) : "",
          ]) {
            if (!k || !hits.has(k)) continue;
            hits.get(k)!.add(id);
          }
        }
        for (const l of batch) {
          hits.set("p" + key(l.phone), new Set());
          if (l.cedula) hits.set("d" + normalizeCedula(l.cedula), new Set());
        }
        if (!batch.length) return;
        for (const table of ["customer", "lead"] as const) {
          let cursor = "";
          for (;;) {
            const args = {
              where: { id: { gt: cursor } },
              select: { id: true, phone: true, cedula: true },
              take: 1000,
              orderBy: { id: "asc" as const },
            };
            const rows =
              table === "customer"
                ? await tx.customer.findMany({
                    ...args,
                    select: {
                      ...args.select,
                      phoneNormalized: true,
                      cedulaNormalized: true,
                    },
                  })
                : await tx.lead.findMany(args);
            for (const r of rows) {
              record(table + r.id, r.phone, r.cedula);
              if (
                "phoneNormalized" in r &&
                typeof r.phoneNormalized === "string"
              )
                record(
                  table + r.id,
                  r.phoneNormalized,
                  "cedulaNormalized" in r &&
                    typeof r.cedulaNormalized === "string"
                    ? r.cedulaNormalized
                    : null,
                );
            }
            if (rows.length < 1000) break;
            cursor = rows[rows.length - 1].id;
          }
        }
        for (const l of batch) {
          const leadId = l.id,
            phone = normalizePhone(l.phone),
            cedula = normalizeCedula(l.cedula ?? "") || null;
          const seller = l.assignedSeller;
          const reason =
            !l.name.trim() ||
            phone.length < 8 ||
            phone.length > 15 ||
            !validId(l.cedula ?? "") ||
            (cedula && !isValidCedula(cedula))
              ? "DATOS"
              : (hits.get("p" + key(phone))?.size ?? 0) > 1 ||
                  (cedula && (hits.get("d" + cedula)?.size ?? 0) > 1)
                ? "IDENTIDAD"
                : seller &&
                    (!seller.isActive ||
                      seller.branchId !== branchId ||
                      !["VENDEDOR", "LIDER_VENTAS"].includes(seller.role))
                  ? "ASIGNACION"
                  : Object.values(l._count).some(Boolean) ||
                      l.activities.some(
                        (a) =>
                          a.customerId ||
                          a.customerFileId ||
                          a.branchId !== branchId,
                      ) ||
                      l.whatsappMessages.some(
                        (m) => m.customerId || key(m.phone) !== key(phone),
                      )
                    ? "RELACIONES"
                    : "";
          if (reason) {
            report.conflicts.push({ leadId, reason });
            continue;
          }
          report.ready++;
          if (mode === "preview") continue;
          await lockIdentity(tx, { phone, cedula });
          const c = await tx.customer.create({
            data: {
              branchId,
              registrationKey: "intake:" + leadId,
              name: l.name,
              phone,
              phoneNormalized: phone,
              email: l.email,
              cedula: cedula ? formatId(cedula) : null,
              cedulaNormalized: cedula,
              assignedSellerId: l.assignedSellerId,
              assignedAt: l.assignedAt,
            },
          });
          const customerId = c.id;
          const linked = await tx.lead.updateMany({
            where: { id: leadId, updatedAt: l.updatedAt, customerId: null },
            data: { customerId,updatedAt:l.updatedAt },
          });
          if (linked.count !== 1) throw Error("STALE_LEAD");
          const file = await initialFile(
            tx,
            c,
            actorUserId,
            { motorcycleInterest: l.motorcycleInterest ?? "" },
            leadId,
            true,
          );
          if (!file) throw Error("INITIAL_FILE");
          await tx.customerFile.update({
            where: { id: file.id },
            data: { commercialStage: phase[l.status] },
          });
          const messages = await tx.whatsAppMessage.updateMany({
            where: { leadId, customerId: null },
            data: { customerId },
          });
          // Link only. Prisma updateMany would rewrite the historical updatedAt.
          const activities=await tx.$executeRaw`UPDATE "activities" SET "customer_id"=${customerId}
            WHERE "lead_id"=${leadId} AND "customer_id" IS NULL AND "branch_id"=${branchId}`
          if (
            messages.count !== l.whatsappMessages.length ||
            activities !== l.activities.length
          )
            throw Error("LINKS_CHANGED");
          report.created++;
          report.messages += messages.count;
          report.activities += activities;
          await tx.userAuditLog.create({
            data: {
              actorUserId,
              targetType: "Lead",
              targetId: leadId,
              action: "INTAKE_MIGRATED",
              description: JSON.stringify({ customerId, fileId: file.id }),
            },
          });
        }
        const after = await totals();
        for (const field of ["customers", "files", "linked"] as const)
          if (after[field] !== before[field] + report.created)
            throw Error("COUNT_MISMATCH");
        if (
          before.sales !== after.sales ||
          before.activities !== after.activities ||
          before.messages !== after.messages
        )
          throw Error("HISTORY_MISMATCH");
        if (mode === "rehearse") throw rollback;
        if (mode === "apply")
          await tx.userAuditLog.create({
            data: {
              actorUserId,
              targetType: "Branch",
              targetId: branchId,
              action: "INTAKE_BATCH",
              description: JSON.stringify(report),
            },
          });
      },
      { isolationLevel: "Serializable", timeout: 60000 },
    );
  } catch (e) {
    if (e !== rollback) throw e;
    report.rolledBack = true;
  }
  return report;
}
