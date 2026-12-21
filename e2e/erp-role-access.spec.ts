import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient, type UserRole } from "@prisma/client";

import { hashPassword } from "@/server/auth/password";
import { POS_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/server/auth/session";

const routes = {
  ADMIN: "/panel/dashboard",
  GERENTE: "/panel/clientes/atencion",
  LIDER_VENTAS: "/panel/dashboard",
  VENDEDOR: "/panel/clientes/atencion",
  CALL_CENTER: "/panel/clientes/atencion",
  CAJERO: "/panel/caja",
  CONTADOR: "/panel/contabilidad",
  MARKETING: "/panel/marketing",
  SOPORTE_TECNICO: "/panel/soporte",
} satisfies Record<UserRole, string>;

const tag = `e2e-erp-roles-${randomUUID()}`;
const password = randomUUID();
const db = new PrismaClient();
let localDatabaseVerified = false;

test.beforeAll(async () => {
  const target = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/motomas_finance_test");
  localDatabaseVerified = true;
  const branch = await db.branch.create({ data: { code: tag, name: tag } });
  const passwordHash = hashPassword(password);
  await db.$transaction(Object.keys(routes).map((value) => {
    const role = value as UserRole;
    return db.user.create({ data: {
      email: `${tag}-${role.toLowerCase()}@test.invalid`, name: `${tag} ${role}`, role, passwordHash,
      branchId: branch.id,
      ...(role === "CALL_CENTER" ? { commercialBranches: { connect: { id: branch.id } } } : {}),
    } });
  }));
});

test.afterAll(async () => {
  if (localDatabaseVerified) {
    await db.user.deleteMany({ where: { email: { startsWith: tag } } });
    await db.branch.deleteMany({ where: { code: tag } });
  }
  await db.$disconnect();
});

for (const [role, route] of Object.entries(routes)) {
  test(`${role} conserva su destino y su sesión interna`, async ({ page, context }) => {
    test.setTimeout(180_000);
    await page.goto("/login");
    await page.locator('input[type="email"]').fill(`${tag}-${role.toLowerCase()}@test.invalid`);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await page.waitForURL((url) => url.pathname === route, { timeout: 120_000 });
    const response = await page.goto("/panel");
    expect(response?.ok()).toBe(true);
    await page.waitForURL((url) => url.pathname === route, { timeout: 120_000 });
    const cookieNames = (await context.cookies()).map(({ name }) => name);
    expect(cookieNames).toContain(SESSION_COOKIE_NAME);
    expect(cookieNames).not.toContain(POS_SESSION_COOKIE_NAME);

    if (role === "ADMIN") {
      await expect(page.getByRole("heading", { name: "Supervisión global", exact: true })).toHaveCount(1);
      await expect(page.getByRole("heading", { name: "Panel general", exact: true })).toHaveCount(1);
    }
    if (role === "CALL_CENTER") {
      await page.goto("/panel/dashboard");
      await expect(page).toHaveURL(/\/panel\/clientes\/atencion$/);
    }
  });
}
