import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { User, UserRole } from "@prisma/client";

import { canOperateCrm } from "@/server/auth/access";
import { GLOBAL_BRANCH_ID, roleEnumToSpanish } from "@/server/auth/roles";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/server/auth/session";
import { getPrisma } from "@/server/db/prisma";
import {
  getWhatsAppSupervision,
  whatsappSupervisionAuditAction,
} from "@/server/marketing/conversations/queries";
import { setDelegatedPermissionAction } from "@/server/permissions/actions";
import { listMarketingUsersWithGrants } from "@/server/permissions/queries";

const database = new URL(process.env.DATABASE_URL ?? "");
assert.ok(["localhost", "127.0.0.1"].includes(database.hostname), "Usa una base local de laboratorio.");
assert.match(database.pathname, /(?:_lab|_test)$/, "Usa una base de laboratorio o pruebas.");
process.env.SESSION_SECRET = "smoke-only-marketing-supervision-synthetic-secret";

const db = getPrisma();
const tag = randomUUID().slice(0, 8);
const prefix = "wa-supervision-" + tag;
const permission = "MARKETING_SUPERVISAR_CONVERSACIONES";
const northLine = prefix + "-north";
const sharedLine = prefix + "-shared";
const unknownLine = prefix + "-unknown";
const phone = "12025550178";
const branches: string[] = [];
const users: string[] = [];
const customers: string[] = [];
const leads: string[] = [];
const filters = { branch: "", search: "", thread: "", page: 1, messagePage: 1 };

async function signIn(user: User) {
  const token = await createSessionToken({
    uid: user.id,
    name: user.name,
    email: user.email,
    role: roleEnumToSpanish[user.role],
    roleEnum: user.role,
    branchId: GLOBAL_BRANCH_ID,
    branchName: "Todas las sucursales",
  });
  (globalThis as Record<string, unknown>).__motomasSmokeCookies = { [SESSION_COOKIE_NAME]: token };
}

async function branch(label: string) {
  const row = await db.branch.create({ data: { code: prefix + "-" + label, name: label + " " + prefix } });
  branches.push(row.id);
  return row;
}

async function account(name: string, role: UserRole, branchId?: string) {
  const row = await db.user.create({
    data: { name, role, email: prefix + "-" + name + "@example.test", passwordHash: "synthetic", branchId },
  });
  users.push(row.id);
  return row;
}

async function customer(name: string, branchId: string, assignedSellerId?: string) {
  const row = await db.customer.create({
    data: { name, branchId, phone, phoneNormalized: phone, assignedSellerId },
  });
  customers.push(row.id);
  return row;
}

async function lead(name: string, branchId: string, assignedSellerId: string, customerId?: string) {
  const row = await db.lead.create({
    data: { name, branchId, phone, assignedSellerId, customerId, trackingCode: prefix + "-" + name },
  });
  leads.push(row.id);
  return row;
}

async function main() {
  const north = await branch("Norte");
  const south = await branch("Sur");
  const admin = await account("Admin", "ADMIN");
  const marketing = await account("Marketing", "MARKETING");
  const sellerA = await account("AsesorNorte", "VENDEDOR", north.id);
  const sellerB = await account("AsesorSur", "CALL_CENTER", south.id);
  const contactA = await customer("ClienteNorte", north.id, sellerA.id);
  const contactB = await customer("ClienteSur", south.id, sellerB.id);
  const unassigned = await customer("SinAsesor", north.id);
  const archived = await customer("Archivado", north.id, sellerA.id);
  await db.customer.update({ where: { id: archived.id }, data: { archivedAt: new Date() } });
  const leadA = await lead("ProspectoNorte", north.id, sellerA.id);
  const converted = await lead("ConvertidoNorte", north.id, sellerA.id, contactA.id);
  const foreign = await lead("ProspectoSur", south.id, sellerB.id, contactB.id);

  await db.messagingLine.createMany({ data: [
    { id: northLine, label: "Línea Norte", branchId: north.id, enabled: true },
    { id: sharedLine, label: "Línea compartida", enabled: true },
  ] });
  const inbound = await db.whatsAppMessage.create({ data: {
    direction: "ENTRANTE", origin: "CLIENTE", phone, businessNumberId: sharedLine, customerId: contactA.id,
    body: "Mensaje ficticio entrante", createdAt: new Date("2026-12-28T15:00:00Z"),
  } });
  const reply = await db.whatsAppMessage.create({ data: {
    direction: "SALIENTE", origin: "CRM", phone, businessNumberId: sharedLine, customerId: contactA.id,
    leadId: converted.id, senderId: sellerA.id, body: "Respuesta ficticia", createdAt: new Date("2026-12-28T15:01:00Z"),
  } });
  const southMessage = await db.whatsAppMessage.create({ data: {
    direction: "ENTRANTE", phone, businessNumberId: sharedLine, customerId: contactB.id, leadId: foreign.id,
    body: "Mensaje de otra sucursal",
  } });
  const leadMessage = await db.whatsAppMessage.create({ data: {
    direction: "ENTRANTE", phone, businessNumberId: northLine, leadId: leadA.id, body: "Lead de la sucursal",
  } });
  const mobile = await db.whatsAppMessage.create({ data: {
    direction: "SALIENTE", origin: "APP", phone, businessNumberId: northLine,
    customerId: contactA.id, body: "Mensaje desde la app",
  } });
  await db.whatsAppMessage.createMany({ data: [
    { direction: "ENTRANTE", phone, businessNumberId: sharedLine, customerId: contactA.id, leadId: foreign.id },
    { direction: "ENTRANTE", phone, businessNumberId: northLine, customerId: contactB.id },
    { direction: "ENTRANTE", phone, businessNumberId: sharedLine },
    { direction: "ENTRANTE", phone, businessNumberId: sharedLine, customerId: unassigned.id },
    { direction: "ENTRANTE", phone, businessNumberId: northLine, customerId: archived.id },
    { direction: "ENTRANTE", phone, businessNumberId: unknownLine, customerId: contactA.id },
  ] });

  const grant = { userId: marketing.id, permission, mode: "BRANCHES", branchCodes: [north.code] } as const;
  const grantInput = { ...grant, branchCodes: [...grant.branchCodes] };
  await signIn(marketing);
  assert.equal(await getWhatsAppSupervision(filters), null);
  assert.equal((await setDelegatedPermissionAction(grantInput)).ok, false);
  assert.equal(canOperateCrm("MARKETING"), false);

  await signIn(admin);
  assert.equal((await setDelegatedPermissionAction(grantInput)).ok, true);
  const configured = (await listMarketingUsersWithGrants()).find((account) => account.userId === marketing.id);
  assert.deepEqual(configured?.grants[permission], { mode: "BRANCHES", branchCodes: [north.code] });

  await signIn(marketing);
  const list = await getWhatsAppSupervision(filters);
  assert.ok(list);
  assert.deepEqual(list.branches.map(({ id }) => id), [north.id]);
  assert.deepEqual(new Set(list.conversations.map(({ anchorId }) => anchorId)), new Set([reply.id, leadMessage.id, mobile.id]));
  assert.equal((await getWhatsAppSupervision({ ...filters, branch: south.code }))?.conversations.length, 0);
  assert.equal((await getWhatsAppSupervision({ ...filters, search: "asesornorte" }))?.conversations.length, 3);
  assert.equal((await getWhatsAppSupervision({ ...filters, search: "ClienteSur" }))?.conversations.length, 0);
  assert.equal((await getWhatsAppSupervision({ ...filters, thread: southMessage.id }))?.thread, null);
  assert.equal(await db.userAuditLog.count({ where: { actorUserId: marketing.id, action: whatsappSupervisionAuditAction } }), 0);

  const selected = (await getWhatsAppSupervision({ ...filters, thread: inbound.id }))?.thread;
  assert.ok(selected);
  assert.deepEqual(selected.messages.map(({ id }) => id), [inbound.id, reply.id]);
  assert.equal(selected.messages[1].sender, sellerA.name);
  const audit = await db.userAuditLog.findFirstOrThrow({
    where: { actorUserId: marketing.id, action: whatsappSupervisionAuditAction },
  });
  assert.equal(audit.targetId, contactA.id);
  assert.deepEqual(JSON.parse(audit.description ?? ""), { branchId: north.id, lineId: sharedLine });

  await signIn(sellerA);
  assert.equal(await getWhatsAppSupervision({ ...filters, thread: inbound.id }), null);
  await signIn(sellerB);
  assert.equal(await getWhatsAppSupervision({ ...filters, thread: southMessage.id }), null);
  await signIn(admin);
  assert.equal((await getWhatsAppSupervision({ ...filters, branch: south.code, thread: southMessage.id }))?.thread?.recordId, contactB.id);
  assert.equal((await setDelegatedPermissionAction({ ...grantInput, mode: "ALL" })).ok, true);
  await signIn(marketing);
  assert.equal((await getWhatsAppSupervision({ ...filters, branch: south.code, thread: southMessage.id }))?.thread?.recordId, contactB.id);
  await db.branch.update({ where: { id: south.id }, data: { isActive: false } });
  assert.equal((await getWhatsAppSupervision({ ...filters, thread: southMessage.id }))?.thread, null);
  await signIn(admin);
  assert.equal((await setDelegatedPermissionAction({ ...grantInput, mode: "NONE" })).ok, true);
  await signIn(marketing);
  assert.equal(await getWhatsAppSupervision({ ...filters, thread: inbound.id }), null);

  console.log("OK — supervisión de WhatsApp por sucursal, líneas separadas, auditoría y revocación");
}

try {
  await main();
} finally {
  await db.userAuditLog.deleteMany({ where: { actorUserId: { in: users } } });
  await db.userPermissionGrant.deleteMany({ where: { userId: { in: users } } });
  await db.whatsAppMessage.deleteMany({ where: { businessNumberId: { in: [northLine, sharedLine, unknownLine] } } });
  await db.messagingLine.deleteMany({ where: { id: { in: [northLine, sharedLine] } } });
  await db.lead.deleteMany({ where: { id: { in: leads } } });
  await db.customer.deleteMany({ where: { id: { in: customers } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.branch.deleteMany({ where: { id: { in: branches } } });
  await db.$disconnect();
}
