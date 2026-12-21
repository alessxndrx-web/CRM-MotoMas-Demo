import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";

import { loginAction } from "@/server/auth/actions";
import { trustedLoginIp } from "@/server/auth/login-throttle";
import { hashPassword } from "@/server/auth/password";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/server/auth/session";
import { getPrisma } from "@/server/db/prisma";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/motomas_finance_test");
process.env.AUTH_LOGIN_THROTTLE_ENABLED = "true";
process.env.AUTH_LOGIN_EMAIL_ATTEMPTS = "3";
process.env.AUTH_LOGIN_IP_ATTEMPTS = "2";
process.env.SESSION_SECRET = randomUUID();
delete process.env.AUTH_LOGIN_IP_HEADER;

const db = getPrisma();
const started = new Date();
const email = `login-${randomUUID()}@test.invalid`;
const unknown = `login-${randomUUID()}@test.invalid`;
const ip = "192.0.2.1";
const password = randomUUID();
const user = await db.user.create({ data: { email, passwordHash: hashPassword(password), role: "ADMIN", name: "Login" } });
const key = (scope: string, value: string) => createHmac("sha256", process.env.SESSION_SECRET!)
  .update(`motomas/login-throttle/v1/${scope}/${value}`).digest("hex");
const cookies: Record<string, string> = {};
const headers = new Headers();
Object.assign(globalThis, { __motomasSmokeCookies: cookies, __motomasSmokeHeaders: headers });
const rejected = { ok: false, error: "Correo o contraseña incorrectos." };
const findAudits = () => db.userAuditLog.findMany({ where: { action: "AUTH_LOGIN_THROTTLED", createdAt: { gte: started } } });

try {
  const attempts = await Promise.all(Array.from({ length: 5 }, () => loginAction({ email: ` ${email.toUpperCase()} `, password: "wrong" })));
  attempts.forEach((attempt) => assert.deepEqual(attempt, rejected));
  assert.deepEqual(await loginAction({ email, password }), rejected);
  assert.equal(cookies[SESSION_COOKIE_NAME], undefined);
  const bucket = await db.loginAttemptBucket.findUniqueOrThrow({ where: { key: key("email", email) } });
  assert.equal(bucket.attempts, 3);
  assert.ok(bucket.blocked && bucket.expiresAt > new Date());
  const lockoutAudits = await findAudits();
  assert.equal(lockoutAudits.length, 1);
  assert.equal(lockoutAudits[0].actorUserId, null);
  assert.equal(lockoutAudits[0].targetId, null);

  await db.loginAttemptBucket.update({ where: { key: bucket.key }, data: { expiresAt: new Date(0) } });
  assert.equal((await loginAction({ email, password })).ok, true);
  assert.equal((await verifySessionToken(cookies[SESSION_COOKIE_NAME]))?.uid, user.id);
  assert.equal(await db.loginAttemptBucket.findUnique({ where: { key: bucket.key } }), null);

  process.env.AUTH_LOGIN_IP_HEADER = "x-test-ingress-ip";
  assert.equal(trustedLoginIp(new Headers({ "x-forwarded-for": ip })), null);
  assert.equal(trustedLoginIp(new Headers({ "x-test-ingress-ip": `${ip}, ${ip}` })), null);
  assert.equal(trustedLoginIp(new Headers({ "x-test-ingress-ip": "2001:0db8::1" })), "2001:db8::1");
  headers.set("x-test-ingress-ip", ip);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    assert.deepEqual(await loginAction({ email: unknown, password }), rejected);
  }
  assert.deepEqual(await loginAction({ email, password }), rejected);
  assert.equal((await findAudits()).length, 2);
  process.env.AUTH_LOGIN_THROTTLE_ENABLED = "false";
  assert.equal((await loginAction({ email, password })).ok, true);
  console.log("OK intentos simultáneos, IP confiable, auditoría, expiración y rollback en /login");
} finally {
  const audits = await findAudits();
  await db.userAuditLog.deleteMany({ where: { id: { in: audits.map(({ id }) => id) } } });
  await db.loginAttemptBucket.deleteMany({ where: { key: { in: [key("email", email), key("email", unknown), key("ip", ip)] } } });
  await db.user.delete({ where: { id: user.id } });
  await db.$disconnect();
}
