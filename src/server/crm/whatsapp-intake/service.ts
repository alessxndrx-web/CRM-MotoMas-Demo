import type { Prisma } from "@prisma/client";
import { canAssignLeads } from "@/server/auth/access";
import type { SessionPayload } from "@/server/auth/session";
import { generateCrmCode } from "@/server/crm/codes";
import { lockIdentity } from "@/server/crm/identity";
import { initialFile } from "@/server/crm/initial";
import { recordLeadAssignment } from "@/server/crm/lead-assignment";
import { phoneMatchKeys } from "@/server/crm/shared";
import { notifyUsers } from "@/server/notifications/service";
import { activeLines } from "@/server/whatsapp/lines";
import type { IntakeField, IntakeFields } from "./model";

export type IntakeMode = "new" | "lead" | "customer";
const sellerRoles = ["VENDEDOR", "LIDER_VENTAS"] as const;

export function canUseWhatsAppIntake(session: SessionPayload) {
  return session.roleEnum === "VENDEDOR" || canAssignLeads(session.roleEnum);
}

export async function getIntakeLineIds(db: Prisma.TransactionClient, session: SessionPayload) {
  const lines = await db.messagingLine.findMany({
    where: {
      enabled: true,
      intakeSeller: { isActive: true, role: { in: [...sellerRoles] } },
      branch: { isActive: true, ...(session.roleEnum === "ADMIN" ? {} : { code: session.branchId }) },
      ...(session.roleEnum === "ADMIN" ? {} : { intakeSellerId: session.uid }),
    },
    select: { id: true, branchId: true, intakeSeller: { select: { branchId: true } } },
  });
  return lines.filter((line) => line.intakeSeller?.branchId === line.branchId).map(({ id }) => id);
}

export async function loadIntake(db: Prisma.TransactionClient, session: SessionPayload, messageId: string) {
  if (!canUseWhatsAppIntake(session)) return null;
  const anchor = await db.whatsAppMessage.findFirst({ where: { id: messageId, direction: "ENTRANTE" } });
  if (!anchor?.businessNumberId || !/^\d{8,15}$/.test(anchor.phone)) return null;
  const line = (await activeLines(db)).find(({ id }) => id === anchor.businessNumberId);
  if (!line) return null;

  const customer = anchor.customerId ? await db.customer.findFirst({
    where: { id: anchor.customerId, archivedAt: null },
  }) : null;
  const lead = !anchor.customerId && anchor.leadId ? await db.lead.findFirst({
    where: { id: anchor.leadId, customerId: null, archivedAt: null, status: { notIn: ["EXPEDIENTE", "DESCARTADO"] } },
  }) : null;
  if ((anchor.customerId && !customer) || (!anchor.customerId && anchor.leadId && !lead)) return null;

  const target = customer ?? lead;
  const configuredLine = target ? null : await db.messagingLine.findUnique({ where: { id: line.id } });
  if (!target && !configuredLine?.enabled) return null;
  const owner = await db.user.findFirst({
    where: {
      id: (target ? target.assignedSellerId : configuredLine?.intakeSellerId) ?? "",
      role: { in: [...sellerRoles] },
      branchId: target?.branchId ?? line.branchId ?? "",
      branch: { isActive: true, ...(session.roleEnum === "ADMIN" ? {} : { code: session.branchId }) },
      isActive: true,
    },
    select: { id: true, name: true, branchId: true },
  });
  if (!owner?.branchId || (line.branchId && owner.branchId !== line.branchId)) return null;
  // La cola de mensajes sin ficha se comparte sólo con el responsable de la línea.
  if (session.roleEnum !== "ADMIN" && owner.id !== session.uid && (!target || !canAssignLeads(session.roleEnum))) return null;

  const mode: IntakeMode = customer ? "customer" : lead ? "lead" : "new";
  const editable: IntakeField[] = [];
  if (!target) editable.push("name", "email", "interest", "address", "notes");
  if (target && !target.email) editable.push("email");
  if (customer && !customer.address) editable.push("address");
  if (lead && !lead.motorcycleInterest) editable.push("interest");
  if (lead && !lead.notes) editable.push("notes");
  const thread: Prisma.WhatsAppMessageWhereInput = {
    businessNumberId: line.id,
    phone: { in: phoneMatchKeys(anchor.phone) },
    ...(customer ? { customerId: customer.id } : { customerId: null, leadId: lead?.id ?? null }),
  };
  return {
    anchor, customer, lead, mode, editable, owner, thread, branchId: owner.branchId,
    version: [mode, owner.id, target?.id ?? line.id, (target?.updatedAt ?? configuredLine?.updatedAt)?.toISOString()].join("/"),
  };
}

export async function hasIntakeConflict(db: Prisma.TransactionClient, phone: string) {
  const keys = phoneMatchKeys(phone);
  const [customer, lead] = await Promise.all([
    db.customer.findFirst({ where: { phoneNormalized: { in: keys } }, select: { id: true } }),
    db.lead.findFirst({
      where: { phone: { in: keys }, archivedAt: null, status: { notIn: ["EXPEDIENTE", "DESCARTADO"] } },
      select: { id: true },
    }),
  ]);
  return Boolean(customer || lead);
}

export async function saveIntake(
  tx: Prisma.TransactionClient,
  session: SessionPayload,
  input: { messageId: string; version: string; kind: "lead" | "customer"; fields: IntakeFields },
) {
  const source = await loadIntake(tx, session, input.messageId);
  if (!source || source.version !== input.version) throw Error("STALE_INTAKE");

  const { branchId, owner, anchor, thread, customer, lead } = source;
  const fields = Object.fromEntries(source.editable.map((key) => [key, input.fields[key]])) as IntakeFields;
  let id: string;
  let kind: "lead" | "customer";
  let leadCode: string | undefined;
  if (customer) {
    if (!fields.email && !fields.address) throw Error("EMPTY_INTAKE");
    await tx.customer.update({ where: { id: customer.id, updatedAt: customer.updatedAt }, data: { email: fields.email, address: fields.address } });
    id = customer.id;
    kind = "customer";
  } else if (lead) {
    if (!fields.email && !fields.interest && !fields.notes) throw Error("EMPTY_INTAKE");
    await tx.lead.update({
      where: { id: lead.id, updatedAt: lead.updatedAt },
      data: { email: fields.email, motorcycleInterest: fields.interest, notes: fields.notes },
    });
    id = lead.id;
    leadCode = lead.trackingCode;
    kind = "lead";
  } else {
    if (!fields.name) throw Error("MISSING_NAME");
    await lockIdentity(tx, { phone: anchor.phone, cedula: null });
    if (await hasIntakeConflict(tx, anchor.phone)) throw Error("CONTACT_CONFLICT");
    kind = input.kind;
    if (kind === "customer") {
      const created = await tx.customer.create({ data: {
        createdById: session.uid,
        name: fields.name, email: fields.email, address: fields.address,
        phone: anchor.phone, phoneNormalized: anchor.phone, branchId,
        assignedSellerId: owner.id, assignedById: session.uid, assignedAt: new Date(), deskOwnerId: owner.id,
      } });
      id = created.id;
      await initialFile(tx, created, session.uid, { motorcycleInterest: fields.interest, notes: fields.notes });
    } else {
      const created = await tx.lead.create({ data: {
        trackingCode: generateCrmCode("SOL"), name: fields.name, email: fields.email,
        phone: anchor.phone, motorcycleInterest: fields.interest, notes: fields.notes,
        originChannel: "WhatsApp", branchId, createdById: session.uid,
      } });
      id = created.id;
      leadCode = created.trackingCode;
      if (!await recordLeadAssignment(tx, { lead: created, sellerId: owner.id, assignedById: session.uid })) throw Error("STALE_INTAKE");
    }
    const link = kind === "lead" ? { leadId: id } : { customerId: id };
    const claimed = await tx.whatsAppMessage.updateMany({ where: { id: anchor.id, ...thread }, data: link });
    if (claimed.count !== 1) throw Error("STALE_INTAKE");
    await tx.whatsAppMessage.updateMany({ where: thread, data: link });
    await notifyUsers(tx, {
      userIds: [owner.id], exceptUserId: session.uid,
      kind: kind === "lead" ? "LEAD_ASIGNADO" : "CLIENTE_ASIGNADO",
      title: kind === "lead" ? "Te asignaron un lead de WhatsApp" : "Te asignaron un cliente de WhatsApp",
      body: fields.name, ...link,
    });
  }
  await tx.userAuditLog.create({ data: {
    actorUserId: session.uid, action: "WHATSAPP_INTAKE_CONFIRMED", targetType: kind === "lead" ? "Lead" : "Customer", targetId: id,
    description: JSON.stringify({ messageId: anchor.id, lineId: anchor.businessNumberId, sellerId: owner.id, fields: Object.keys(fields).filter((key) => fields[key as IntakeField]) }),
  } });
  return { id, kind, leadCode };
}
