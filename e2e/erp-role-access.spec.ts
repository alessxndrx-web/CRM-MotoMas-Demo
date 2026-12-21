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
let invoiceId = "";
let externalFileId = "";
let sellerFileId = "";
let otherSellerFileId = "";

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
      ...(role === "VENDEDOR" ? { themePreference: "OSCURO" } : {}),
    } });
  }));
  const admin = await db.user.findUniqueOrThrow({ where: { email: `${tag}-admin@test.invalid` } });
  const invoice = await db.accountingDocument.create({ data: {
    branchId: branch.id, documentNumber: tag, type: "FACTURA", origin: "CONTABILIDAD", status: "EMITIDO",
    thirdPartyName: "Cliente sintético", concept: "Control de permisos", subtotal: 100, total: 100,
    currency: "NIO", createdByUserId: admin.id, documentDate: new Date(),
  } });
  invoiceId = invoice.id;
  const external = await db.branch.create({ data: { code: `${tag}-externa`, name: "Sucursal externa de prueba" } });
  const customer = await db.customer.create({ data: {
    branchId: external.id, name: tag, phone: "88889999", phoneNormalized: "88889999",
  } });
  const file = await db.customerFile.create({ data: {
    branchId: external.id, customerId: customer.id, fileNumber: tag,
  } });
  externalFileId = file.id;
  await db.quote.create({ data: {
    branchId: external.id, customerFileId: file.id, customerId: customer.id, quoteNumber: tag,
    motorcycleModel: "Prueba", price: 100, currency: "NIO", status: "EMITIDA",
  } });
  const seller = await db.user.findUniqueOrThrow({ where: { email: `${tag}-vendedor@test.invalid` } });
  const otherSeller = await db.user.create({ data: {
    email: `${tag}-otro-vendedor@test.invalid`, name: "Otro vendedor", role: "VENDEDOR", passwordHash, branchId: branch.id,
  } });
  for (const [owner, suffix] of [[seller, "propio"], [otherSeller, "ajeno"]] as const) {
    const name = `${tag}-${suffix}`;
    const phone = suffix === "propio" ? "88889998" : "88889997";
    const client = await db.customer.create({ data: {
      branchId: branch.id, name, phone, phoneNormalized: phone, assignedSellerId: owner.id,
    } });
    await db.lead.create({ data: {
      trackingCode: name, name, phone: client.phone, branchId: branch.id, assignedSellerId: owner.id, customerId: client.id,
    } });
    const expediente = await db.customerFile.create({ data: {
      branchId: branch.id, customerId: client.id, fileNumber: name, sellerId: owner.id,
    } });
    if (suffix === "propio") sellerFileId = expediente.id;
    else otherSellerFileId = expediente.id;
  }
});

test.afterAll(async () => {
  if (localDatabaseVerified) {
    await db.accountingDocument.deleteMany({ where: { documentNumber: tag } });
    await db.quote.deleteMany({ where: { quoteNumber: tag } });
    await db.userAuditLog.deleteMany({ where: { actor: { email: { startsWith: tag } } } });
    await db.customerFile.deleteMany({ where: { fileNumber: { startsWith: tag } } });
    await db.lead.deleteMany({ where: { trackingCode: { startsWith: tag } } });
    await db.customer.deleteMany({ where: { name: { startsWith: tag } } });
    await db.user.deleteMany({ where: { email: { startsWith: tag } } });
    await db.branch.deleteMany({ where: { code: { in: [tag, `${tag}-externa`] } } });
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
    const canDownloadInvoice = role === "ADMIN" || role === "CONTADOR";
    const invoice = await page.request.get(`/api/finance/crm-document/${invoiceId}?kind=invoice&format=pdf`);
    expect(invoice.status()).toBe(canDownloadInvoice ? 200 : 403);
    if (canDownloadInvoice) {
      expect(invoice.headers()["cache-control"]).toBe("private, no-store");
      expect((await invoice.body()).subarray(0, 5).toString()).toBe("%PDF-");
    }
    const externalQuote = await page.request.get(`/api/finance/crm-document/${externalFileId}?kind=quote&format=pdf`);
    expect(externalQuote.status()).toBe(role === "ADMIN" ? 200 : 404);

    if (role === "ADMIN") {
      await expect(page.getByRole("heading", { name: "Supervisión global", exact: true })).toHaveCount(1);
      await expect(page.getByRole("heading", { name: "Panel general", exact: true })).toHaveCount(1);
    }
    if (role === "CALL_CENTER") {
      await page.goto("/panel/dashboard");
      await expect(page).toHaveURL(/\/panel\/clientes\/atencion$/);
    }
    if (role === "VENDEDOR") {
      await page.getByRole("link", { name: "Mis leads", exact: true }).click();
      await expect(page).toHaveURL(/\/panel\/leads$/);
      await expect(page.getByText(`${tag}-propio`, { exact: true }).first()).toBeVisible();
      await expect(page.getByText(`${tag}-ajeno`, { exact: true })).toHaveCount(0);

      await page.getByRole("link", { name: "Expedientes", exact: true }).click();
      await expect(page).toHaveURL(/\/panel\/expedientes$/);
      await expect(page.locator(`a[href="/panel/expedientes?expediente=${otherSellerFileId}"]`)).toHaveCount(0);
      await page.locator(`a[href="/panel/expedientes?expediente=${sellerFileId}"]`).click();
      await expect(page.getByRole("heading", { name: "Editar negociación del expediente" })).toBeVisible();
      const editor = page.locator("form").filter({ has: page.getByRole("button", { name: "Guardar negociación" }) });
      await editor.getByLabel("Motocicleta", { exact: true }).fill("Moto de prueba actualizada");
      await editor.getByRole("radio", { name: "Sí aplica" }).check();
      const lender = editor.getByRole("checkbox", { name: "Credex", exact: true });
      const lenderTile = lender.locator("..");
      await expect(lenderTile).toHaveCSS("background-color", "rgb(18, 26, 43)");
      await lender.check();
      await expect(lenderTile).toHaveCSS("background-color", "rgb(21, 46, 55)");
      await editor.getByRole("button", { name: "Guardar negociación" }).click();
      await expect(editor.getByText("Guardado", { exact: true })).toBeVisible();
      const saved = await db.customerFile.findUniqueOrThrow({ where: { id: sellerFileId } });
      expect(saved.motorcycleInterest).toBe("Moto de prueba actualizada");
      expect(saved.lender).toBe("Credex");

      await page.goto(`/panel/expedientes?expediente=${otherSellerFileId}`);
      await expect(page).toHaveURL(/\/panel\/expedientes$/);
      await expect(page.getByRole("button", { name: "Guardar negociación" })).toHaveCount(0);
    }
  });
}
