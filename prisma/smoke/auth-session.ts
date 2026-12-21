import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getCurrentUserSession } from "@/server/auth/context";
import { hashPassword } from "@/server/auth/password";
import {
  createPortalToken,
  createPosSessionToken,
  createSessionToken,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/server/auth/session";
import { authenticate } from "@/server/auth/user-store";
import { getPrisma } from "@/server/db/prisma";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/motomas_finance_test");
process.env.AUTH_SESSION_VERSION_ENABLED = "true";
process.env.AUTH_ALLOW_LEGACY_SESSION = "true";

const db = getPrisma();
const email = `session-${randomUUID()}@test.invalid`;
const password = randomUUID();
const user = await db.user.create({ data: { email, name: "Sesión", role: "ADMIN", passwordHash: hashPassword(password) } });
const base = {
  uid: user.id, email, name: user.name, role: "Administrador", roleEnum: "ADMIN",
  branchId: "all", branchName: "Todas las sucursales",
} as const;
const setCookie = (value: string) => {
  (globalThis as Record<string, unknown>).__motomasSmokeCookies = { [SESSION_COOKIE_NAME]: value };
};

try {
  const legacy = await createSessionToken(base);
  setCookie(legacy);
  assert.equal((await getCurrentUserSession())?.uid, user.id);
  process.env.AUTH_ALLOW_LEGACY_SESSION = "false";
  assert.equal(await verifySessionToken(legacy), null);
  process.env.AUTH_ALLOW_LEGACY_SESSION = "true";

  const authenticated = await authenticate(email, password);
  assert.equal(authenticated?.sessionVersion, 0);
  const versioned = await createSessionToken({ ...base, sessionVersion: 0 });
  setCookie(versioned);
  assert.equal((await getCurrentUserSession())?.roleEnum, "ADMIN");
  await db.user.update({ where: { id: user.id }, data: { name: "Nombre nuevo" } });
  assert.equal((await getCurrentUserSession())?.name, "Nombre nuevo");

  const nextPassword = randomUUID();
  await db.user.update({ where: { id: user.id }, data: { passwordHash: hashPassword(nextPassword) } });
  assert.equal(await getCurrentUserSession(), null);
  setCookie(legacy);
  assert.equal(await getCurrentUserSession(), null);
  assert.equal(await authenticate(email, password), null);
  const passwordChanged = await authenticate(email, nextPassword);
  assert.equal(passwordChanged?.sessionVersion, 1);
  setCookie(await createSessionToken({ ...base, sessionVersion: 1 }));
  assert.ok(await getCurrentUserSession());

  const reassigned = await db.user.update({ where: { id: user.id }, data: { role: "CONTADOR" } });
  assert.equal(reassigned.sessionVersion, 2);
  assert.equal(await getCurrentUserSession(), null);
  process.env.AUTH_SESSION_VERSION_ENABLED = "false";
  assert.equal((await getCurrentUserSession())?.roleEnum, "CONTADOR");
  process.env.AUTH_SESSION_VERSION_ENABLED = "true";

  setCookie(await createSessionToken({ ...base, role: "Contador", roleEnum: "CONTADOR", sessionVersion: 2 }));
  assert.ok(await getCurrentUserSession());
  await db.user.update({ where: { id: user.id }, data: { isActive: false } });
  assert.equal(await getCurrentUserSession(), null);
  await db.user.update({ where: { id: user.id }, data: { isActive: true } });
  assert.equal(await getCurrentUserSession(), null);

  const pos = await createPosSessionToken({ operatorId: "pos", auditUserId: user.id, username: "pos", branchId: "a", branchCode: "a", branchName: "A", sessionVersion: 0 });
  assert.equal(await verifySessionToken(pos), null);
  assert.equal(await verifySessionToken(await createPortalToken({ customerId: "portal", trackingCode: null })), null);
  console.log("OK sesión heredada, versiones, baja/reactivación, rollback y separación POS/portal");
} finally {
  await db.user.delete({ where: { id: user.id } });
  await db.$disconnect();
}
