import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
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
  INVENTARIANTE: "/panel/inventario/movimientos",
} satisfies Record<UserRole, string>;

const tag = `e2e-erp-roles-${randomUUID()}`;
const password = randomUUID();
const db = new PrismaClient();
let localDatabaseVerified = false;
let invoiceId = "";
let externalFileId = "";
let sellerFileId = "";
let otherSellerFileId = "";
let foreignFileOnOwnCustomerId = "";
let unassignedFileOnOwnCustomerId = "";
let branchId = "";
let customerId = "";
let otherCustomerId = "";
let otherSellerId = "";
const intakeTestLines: string[] = [];

test.beforeAll(async () => {
  const target = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/motomas_finance_test");
  localDatabaseVerified = true;
  const branch = await db.branch.create({ data: { code: tag, name: tag } });
  branchId = branch.id;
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
  otherSellerId = otherSeller.id;
  for (const [owner, suffix] of [[seller, "propio"], [otherSeller, "ajeno"]] as const) {
    const name = `${tag}-${suffix}`;
    const phone = suffix === "propio" ? "88889998" : "88889997";
    const client = await db.customer.create({ data: {
      branchId: branch.id, name, phone, phoneNormalized: phone, assignedSellerId: owner.id,
      ...(suffix === "ajeno" ? { deskOwnerId: seller.id } : {}),
    } });
    await db.lead.create({ data: {
      trackingCode: name, name, phone: client.phone, branchId: branch.id, assignedSellerId: owner.id, customerId: client.id,
    } });
    const expediente = await db.customerFile.create({ data: {
      branchId: branch.id, customerId: client.id, fileNumber: name, sellerId: owner.id,
    } });
    if (suffix === "propio") {
      sellerFileId = expediente.id;
      customerId = client.id;
    }
    else {
      otherSellerFileId = expediente.id;
      otherCustomerId = client.id;
    }
  }
  const [foreign, unassigned] = await db.$transaction([
    db.customerFile.create({ data: {
      branchId, customerId, sellerId: otherSeller.id, fileNumber: `${tag}-expediente-de-otro`,
    } }),
    db.customerFile.create({ data: {
      branchId, customerId, fileNumber: `${tag}-expediente-sin-vendedor`,
    } }),
  ]);
  foreignFileOnOwnCustomerId = foreign.id;
  unassignedFileOnOwnCustomerId = unassigned.id;
  await db.quote.create({ data: {
    branchId, customerId, customerFileId: foreign.id, quoteNumber: `${tag}-cotizacion-ajena`,
    motorcycleModel: "Prueba", price: 100, currency: "NIO", status: "EMITIDA",
  } });
});

test.afterAll(async () => {
  if (localDatabaseVerified) {
    if (branchId) {
      await db.whatsAppMessage.deleteMany({ where: { businessNumberId: { in: intakeTestLines } } });
      await db.messagingLine.deleteMany({ where: { id: { in: intakeTestLines } } });
      await db.motorcycleBillingRequest.deleteMany({ where: { branchId } });
      await db.financialAuditEvent.deleteMany({ where: { branchId } });
      await db.postingRecord.deleteMany({ where: { branchId } });
      await db.journalEntryLine.deleteMany({ where: { entry: { branchId } } });
      await db.journalEntry.deleteMany({ where: { branchId } });
      await db.cashDocumentItem.deleteMany({ where: { document: { branchId } } });
      await db.cashDocument.deleteMany({ where: { branchId } });
      await db.cashSession.deleteMany({ where: { branchId } });
      await db.accountMappingRule.deleteMany({ where: { set: { branchId } } });
      await db.accountMappingSet.deleteMany({ where: { branchId } });
      await db.chartAccount.deleteMany({ where: { code: { startsWith: tag } } });
      await db.inventoryMovement.deleteMany({ where: { branchId } });
      await db.motorcycleUnit.deleteMany({ where: { branchId } });
      await db.activity.deleteMany({ where: { branchId } });
    }
    await db.accountingDocument.deleteMany({ where: { documentNumber: tag } });
    await db.quote.deleteMany({ where: { quoteNumber: { startsWith: tag } } });
    await db.userAuditLog.deleteMany({ where: { actor: { email: { startsWith: tag } } } });
    await db.customerFile.deleteMany({ where: { OR: [{ fileNumber: { startsWith: tag } }, { branchId }] } });
    await db.lead.deleteMany({ where: { OR: [{ trackingCode: { startsWith: tag } }, { branchId }] } });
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
      const actor = await db.user.findUniqueOrThrow({ where: { email: `${tag}-call_center@test.invalid` } });
      const colleague = await db.user.create({ data: {
        name: `${tag}-colega-cc`, email: `${tag}-colega-cc@test.invalid`, role: "CALL_CENTER",
        passwordHash: actor.passwordHash, branchId, commercialBranches: { connect: { id: branchId } },
      } });
      const cases = await Promise.all((["propio", "ajeno", "sin-autor"] as const).map(async (kind, index) => {
        const author = kind === "propio" ? actor.id : kind === "ajeno" ? colleague.id : null;
        const phone = `5055800321${index}`;
        const customer = await db.customer.create({ data: {
          name: `${tag}-cliente-cc-${kind}`, branchId, phone, phoneNormalized: phone,
          createdById: author, assignedSellerId: kind === "propio" ? null : actor.id,
          deskOwnerId: kind === "propio" ? colleague.id : actor.id,
        } });
        const lead = await db.lead.create({ data: {
          trackingCode: `${tag}-lead-cc-${kind}`, name: `${tag}-lead-cc-${kind}`, branchId,
          phone: `5055800322${index}`, createdById: author,
          assignedSellerId: kind === "propio" ? colleague.id : actor.id,
        } });
        return { lead, customer };
      }));
      const [own, foreign, unknown] = cases;
      const ownFile = await db.customerFile.create({ data: {
        customerId: own.customer.id, branchId, fileNumber: `${tag}-exp-cc-propio`, createdById: actor.id,
      } });
      const foreignFile = await db.customerFile.create({ data: {
        customerId: own.customer.id, branchId, fileNumber: `${tag}-exp-cc-ajeno`, createdById: colleague.id, sellerId: actor.id,
      } });
      await page.goto("/panel/dashboard");
      await expect(page).toHaveURL(/\/panel\/clientes\/atencion$/);
      await expect(page.getByText(own.lead.name, { exact: true })).toBeVisible();
      await expect(page.getByText(own.customer.name, { exact: true })).toBeVisible();
      expect(await page.getByRole("button", { name: "Atender en Clientes" }).count()).toBe(1);
      for (const record of [foreign, unknown]) {
        await expect(page.getByText(record.lead.name, { exact: true })).toHaveCount(0);
        await expect(page.getByText(record.customer.name, { exact: true })).toHaveCount(0);
      }
      await page.goto(`/panel/clientes/atencion?q=${foreign.lead.name}`);
      await expect(page.getByRole("button", { name: "Atender en Clientes" })).toHaveCount(0);
      await page.goto(`/panel/clientes/${foreign.customer.id}`);
      await expect(page.getByRole("heading", { name: "404", exact: true })).toBeVisible();
      await page.goto(`/panel/clientes/${own.customer.id}`);
      await expect(page.getByText(ownFile.fileNumber, { exact: true }).first()).toBeVisible();
      await expect(page.getByText(foreignFile.fileNumber, { exact: true })).toHaveCount(0);
      await page.goto(`/panel/expedientes?expediente=${foreignFile.id}`);
      await expect(page).toHaveURL(/\/panel\/clientes$/);

      await page.goto("/panel/clientes/atencion");
      await page.getByRole("button", { name: "Atender en Clientes" }).click();
      await expect(page.getByRole("heading", { name: own.lead.name, exact: true })).toBeVisible();
      const converted = await db.customer.findFirstOrThrow({ where: { phoneNormalized: own.lead.phone, branchId } });
      expect(converted.createdById).toBe(actor.id);
      expect(await db.customerFile.count({ where: { customerId: converted.id, createdById: actor.id } })).toBe(1);
    }
    if (role === "ADMIN" || role === "GERENTE" || role === "LIDER_VENTAS") {
      await page.goto(`/panel/expedientes?expediente=${sellerFileId}`);
      await expect(page.getByRole("heading", { name: "Editar negociación del expediente" })).toBeVisible();
      const editor = page.locator("form").filter({ has: page.getByRole("button", { name: "Guardar negociación" }) });
      await editor.getByLabel("Motocicleta", { exact: true }).fill(`Edición de ${role}`);
      await editor.getByRole("button", { name: "Guardar negociación" }).click();
      await expect(editor.getByText("Guardado", { exact: true })).toBeVisible();
      expect((await db.customerFile.findUniqueOrThrow({ where: { id: sellerFileId } })).motorcycleInterest)
        .toBe(`Edición de ${role}`);
    }
    if (role === "INVENTARIANTE") {
      await expect(page.getByRole("heading", { name: "Mover entre inventarios" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Expedientes", exact: true })).toHaveCount(0);
    }
    if (role === "VENDEDOR") {
      await page.getByRole("link", { name: "Mis leads", exact: true }).click();
      await expect(page).toHaveURL(/\/panel\/leads$/);
      await expect(page.getByText(`${tag}-propio`, { exact: true }).first()).toBeVisible();
      await expect(page.getByText(`${tag}-ajeno`, { exact: true })).toHaveCount(0);

      await page.goto("/panel/clientes");
      await expect(page.locator(`a[href="/panel/clientes/${customerId}"]`).first()).toBeVisible();
      await expect(page.locator(`a[href="/panel/clientes/${otherCustomerId}"]`)).toHaveCount(0);
      await page.goto(`/panel/clientes/${otherCustomerId}`);
      await expect(page.getByRole("heading", { name: "404", exact: true })).toBeVisible();
      await expect(page.getByText(`${tag}-ajeno`, { exact: true })).toHaveCount(0);
      await page.goto(`/panel/clientes/${customerId}`);
      await expect(page.getByText(`${tag}-expediente-de-otro`, { exact: false })).toHaveCount(0);
      await expect(page.getByText(`${tag}-expediente-sin-vendedor`, { exact: false }).first()).toBeVisible();
      await expect(page.getByRole("link", { name: "Abrir expediente" }).first())
        .toHaveAttribute("href", `/panel/expedientes?expediente=${unassignedFileOnOwnCustomerId}`);
      await expect(page.getByRole("link", { name: "Llamar" })).toHaveAttribute("href", "tel:88889998");

      await page.getByText("Agendar seguimiento", { exact: true }).click();
      const schedule = page.locator("form").filter({ has: page.getByRole("button", { name: "Agendar", exact: true }) });
      const when = await schedule.getByLabel("Fecha y hora de Nicaragua").inputValue();
      expect(when).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
      await schedule.getByLabel("Compromiso", { exact: true }).fill("Confirmar disponibilidad con el cliente");
      await schedule.getByRole("button", { name: "Agendar", exact: true }).click();
      const followUp = page.getByRole("listitem").filter({ hasText: "Confirmar disponibilidad con el cliente" });
      await expect(followUp).toBeVisible();
      const task = await db.activity.findFirstOrThrow({ where: { customerId, description: "Confirmar disponibilidad con el cliente" } });
      expect(task.scheduledAt?.toISOString()).toBe(new Date(`${when}-06:00`).toISOString());
      await followUp.getByText("Registrar resultado", { exact: true }).click();
      await followUp.getByLabel("Resultado", { exact: true }).fill("Cliente localizado");
      await followUp.getByRole("button", { name: "Completar seguimiento" }).click();
      await expect(page.getByText("Sin seguimientos pendientes.", { exact: true })).toBeVisible();
      expect(await db.activity.findUnique({ where: { id: task.id } })).toMatchObject({ status: "COMPLETADA", result: "Cliente localizado" });

      const desktop = page.viewportSize();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByText("Editar datos del cliente", { exact: true }).click();
      const profile = page.locator("form").filter({ has: page.getByRole("button", { name: "Guardar perfil" }) });
      await expect(profile.getByLabel("Teléfono", { exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      if (desktop) await page.setViewportSize(desktop);
      await profile.getByLabel("Teléfono", { exact: true }).fill("+505 8888-9997");
      await profile.getByRole("button", { name: "Guardar perfil" }).click();
      await expect(profile.getByRole("status")).toHaveText("El teléfono requiere revisión antes de guardarlo.");
      await profile.getByLabel("Nombre completo", { exact: true }).fill(`${tag}-nombre-editado`);
      await profile.getByLabel("Teléfono", { exact: true }).fill("+505 5934-7219");
      await profile.getByLabel("Correo", { exact: true }).fill("contacto-editado@test.invalid");
      await profile.getByLabel("Dirección", { exact: true }).fill("Dirección de prueba");
      await profile.getByRole("button", { name: "Guardar perfil" }).click();
      await expect(profile.getByRole("status")).toHaveText("Guardado");
      const editedCustomer = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
      expect(editedCustomer).toMatchObject({
        name: `${tag}-nombre-editado`, phone: "50559347219", phoneNormalized: "50559347219",
        email: "contacto-editado@test.invalid", address: "Dirección de prueba",
      });
      await expect(page.getByRole("heading", { name: `${tag}-nombre-editado`, exact: true }).first()).toBeVisible();
      try {
        await db.customer.update({ where: { id: customerId }, data: { assignedSellerId: otherSellerId } });
        await profile.getByLabel("Dirección", { exact: true }).fill("Edición fuera de cartera");
        await profile.getByRole("button", { name: "Guardar perfil" }).click();
        await expect(profile.getByRole("status")).toHaveText("La ficha cambió. Actualiza antes de guardar.");
        expect((await db.customer.findUniqueOrThrow({ where: { id: customerId } })).address).toBe("Dirección de prueba");
      } finally {
        await db.customer.update({ where: { id: customerId }, data: { assignedSellerId: editedCustomer.assignedSellerId } });
      }

      await page.getByRole("link", { name: "Expedientes", exact: true }).click();
      await expect(page).toHaveURL(/\/panel\/expedientes$/);
      await expect(page.locator(`a[href="/panel/expedientes?expediente=${otherSellerFileId}"]`)).toHaveCount(0);
      await expect(page.locator(`a[href="/panel/expedientes?expediente=${foreignFileOnOwnCustomerId}"]`)).toHaveCount(0);
      await expect(page.locator(`a[href="/panel/expedientes?expediente=${unassignedFileOnOwnCustomerId}"]`)).toBeVisible();
      await page.locator(`a[href="/panel/expedientes?expediente=${sellerFileId}"]`).click();
      await expect(page.getByRole("heading", { name: "Editar negociación del expediente" })).toBeVisible();
      const editor = page.locator("form").filter({ has: page.getByRole("button", { name: "Guardar negociación" }) });
      await editor.getByLabel("Motocicleta", { exact: true }).fill("Moto de prueba actualizada");
      await editor.getByLabel("Observaciones del expediente", { exact: true }).fill("Observación editable de prueba");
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
      expect(saved.notes).toBe("Observación editable de prueba");

      const foreignQuote = await page.request.get(`/api/finance/crm-document/${foreignFileOnOwnCustomerId}?kind=quote&format=pdf`);
      expect(foreignQuote.status()).toBe(404);
      await page.goto(`/panel/expedientes?expediente=${foreignFileOnOwnCustomerId}`);
      await expect(page).toHaveURL(/\/panel\/expedientes$/);
      await expect(page.getByRole("button", { name: "Guardar negociación" })).toHaveCount(0);

      await page.goto(`/panel/expedientes?expediente=${otherSellerFileId}`);
      await expect(page).toHaveURL(/\/panel\/expedientes$/);
      await expect(page.getByRole("button", { name: "Guardar negociación" })).toHaveCount(0);
    }
  });
}

test("La IA de WhatsApp propone datos y guarda la cartera del vendedor de la línea", async ({ page, context }) => {
  test.skip(process.env.CRM_AI_E2E_MODEL !== "true", "Requiere el modelo local simulado de la prueba.");
  test.setTimeout(120_000);
  const localModel = new URL(process.env.CRM_AI_OLLAMA_URL ?? "");
  assert.equal(localModel.hostname, "127.0.0.1");
  const prompts: string[] = [];
  const model = createServer(async (request, response) => {
    if (request.url !== "/api/chat") { response.writeHead(404).end(); return; }
    let body = "";
    for await (const chunk of request) body += chunk;
    prompts.push(body);
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ message: { content: JSON.stringify({
      name: `${tag}-captacion`, email: "captacion@test.invalid", interest: "Pulsar 160",
      address: "Dirección sintética", notes: "Solicita cotización.", sellerId: otherSellerId,
    }) } }));
  });
  await new Promise<void>((resolve, reject) => {
    model.once("error", reject);
    model.listen(Number(localModel.port), localModel.hostname, resolve);
  });
  try {
    const seller = await db.user.findUniqueOrThrow({ where: { email: `${tag}-vendedor@test.invalid` } });
    const ownLine = String(Date.now());
    const otherLine = String(Number(ownLine) + 1);
    intakeTestLines.push(ownLine, otherLine);
    await db.messagingLine.create({ data: { id: otherLine, label: "Línea de otro vendedor", enabled: true, branchId, intakeSellerId: otherSellerId } });
    await page.goto("/login");
    await page.locator('input[type="email"]').fill(`${tag}-admin@test.invalid`);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await expect(page).toHaveURL(/\/panel\/dashboard$/);
    await page.goto("/panel/configuracion/equipo");
    await page.getByText("WhatsApp Business · líneas autorizadas", { exact: true }).click();
    const registration = page.locator("form").filter({ has: page.getByRole("button", { name: "Registrar línea", exact: true }) });
    await registration.getByLabel("ID de línea", { exact: true }).fill(ownLine);
    await registration.getByLabel("Nombre de línea", { exact: true }).fill("Línea de captación propia");
    await registration.getByLabel("Sede autorizada", { exact: true }).selectOption(branchId);
    await registration.getByLabel("Vendedor para captaciones de esta línea").selectOption(seller.id);
    await registration.getByRole("checkbox", { name: "Visible" }).check();
    await registration.getByRole("button", { name: "Registrar línea", exact: true }).click();
    await expect.poll(() => db.messagingLine.findUnique({ where: { id: ownLine } })).toMatchObject({ intakeSellerId: seller.id, branchId, enabled: true });
    const leadPhone = "50559051061";
    const customerPhone = "50559051062";
    await db.whatsAppMessage.createMany({ data: [
      { businessNumberId: ownLine, phone: leadPhone, direction: "ENTRANTE", body: "Quiero cotizar Pulsar 160" },
      { businessNumberId: ownLine, phone: customerPhone, direction: "ENTRANTE", body: "Quiero crear mi ficha de cliente" },
      { businessNumberId: otherLine, phone: leadPhone, direction: "ENTRANTE", body: "Conversación exclusiva de otra línea" },
    ] });
    await context.clearCookies();
    await page.goto("/login");
    await page.locator('input[type="email"]').fill(seller.email);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await expect(page).toHaveURL(/\/panel\/clientes\/atencion$/);
    const queue = page.locator("details").filter({ has: page.getByText("Captaciones de mis líneas de WhatsApp", { exact: true }) });
    await queue.locator("summary").click();
    await expect(queue.getByText("Conversación exclusiva de otra línea", { exact: true })).toHaveCount(0);
    const leadCard = queue.locator("summary + div, summary ~ div").filter({ hasText: "Quiero cotizar Pulsar 160" });
    await leadCard.getByRole("button", { name: "Rellenar con IA local" }).click();
    await expect(leadCard.getByLabel("Motocicleta de interés")).toHaveValue("Pulsar 160");
    await expect(leadCard.getByText(seller.name, { exact: true })).toBeVisible();
    expect(prompts[0]).toContain("Quiero cotizar Pulsar 160");
    expect(prompts[0]).not.toContain("Conversación exclusiva de otra línea");

    await db.messagingLine.update({ where: { id: ownLine }, data: { intakeSellerId: otherSellerId } });
    await leadCard.getByRole("button", { name: "Confirmar datos" }).click();
    await expect(leadCard.getByRole("status")).toHaveText("La conversación o su asignación cambió. Vuelve a analizarla.");
    expect(await db.lead.count({ where: { branchId, phone: leadPhone } })).toBe(0);
    await db.messagingLine.update({ where: { id: ownLine }, data: { intakeSellerId: seller.id } });
    await leadCard.getByRole("button", { name: "Cancelar" }).click();
    await leadCard.getByRole("button", { name: "Rellenar con IA local" }).click();
    await leadCard.getByRole("button", { name: "Confirmar datos" }).click();
    await expect(page).toHaveURL(/\/panel\/leads\?q=SOL-/);
    const lead = await db.lead.findFirstOrThrow({ where: { branchId, phone: leadPhone } });
    expect(lead).toMatchObject({ name: `${tag}-captacion`, assignedSellerId: seller.id, status: "ASIGNADO", originChannel: "WhatsApp" });
    expect(await db.leadAssignment.count({ where: { leadId: lead.id, sellerId: seller.id } })).toBe(1);
    expect(await db.whatsAppMessage.count({ where: { businessNumberId: ownLine, leadId: lead.id } })).toBe(1);

    await page.goto("/panel/clientes/atencion");
    await queue.locator("summary").click();
    const customerCard = queue.locator("summary ~ div").filter({ hasText: "Quiero crear mi ficha de cliente" });
    await customerCard.getByRole("button", { name: "Completar manualmente" }).click();
    await customerCard.getByLabel("Registrar como").selectOption("customer");
    await customerCard.getByLabel("Nombre completo").fill(`${tag}-cliente-wa`);
    await customerCard.getByRole("button", { name: "Confirmar datos" }).click();
    await expect(page).toHaveURL((url) => url.pathname.startsWith("/panel/clientes/") && url.pathname !== "/panel/clientes/atencion");
    const customer = await db.customer.findFirstOrThrow({ where: { branchId, phone: customerPhone } });
    expect(customer).toMatchObject({ assignedSellerId: seller.id, deskOwnerId: seller.id });
    expect(await db.customerFile.count({ where: { customerId: customer.id, sellerId: seller.id } })).toBe(1);
    expect(await db.whatsAppMessage.count({ where: { businessNumberId: ownLine, customerId: customer.id } })).toBe(1);
    await page.getByRole("button", { name: "Rellenar con IA local" }).click();
    await expect(page.getByLabel("Correo", { exact: true }).last()).toHaveValue("captacion@test.invalid");
    await page.getByRole("button", { name: "Confirmar datos" }).click();
    await expect.poll(() => db.customer.findUnique({ where: { id: customer.id } })).toMatchObject({
      name: `${tag}-cliente-wa`, assignedSellerId: seller.id, email: "captacion@test.invalid", address: "Dirección sintética",
    });
  } finally {
    await new Promise<void>((resolve) => model.close(() => resolve()));
  }
});

test("Inventariante cambia el inventario y Caja distingue factura MotoMas y constancia GM", async ({ page, context }) => {
  test.skip(process.env.ENABLE_MOTORCYCLE_BILLING_REQUESTS !== "true", "Flujo comercial habilitado para esta prueba.");
  test.setTimeout(180_000);
  const cashier = await db.user.findUniqueOrThrow({ where: { email: `${tag}-cajero@test.invalid` } });
  await db.cashSession.create({ data: { branchId, cashierId: cashier.id } });
  const fromDate = new Date("2020-01-01");
  const debit = await db.chartAccount.create({ data: {
    code: `${tag}-cxc`, name: "CxC de prueba", type: "ACTIVO", nature: "DEUDORA", origin: "EMPRESA", effectiveFrom: fromDate,
  } });
  const credit = await db.chartAccount.create({ data: {
    code: `${tag}-ingreso`, name: "Ingreso de prueba", type: "INGRESO", nature: "ACREEDORA", origin: "EMPRESA", effectiveFrom: fromDate,
  } });
  const mapping = {
    code: tag, version: 1, name: tag, status: "ACTIVO" as const, branchId, branchKey: branchId, activeBranchKey: branchId,
    effectiveFrom: fromDate, activatedAt: new Date(), createdByUserId: cashier.id, activatedByUserId: cashier.id,
  };
  const units = await Promise.all((["MOTOMAS", "GM_MOTOS"] as const).map((company) => db.motorcycleUnit.create({
    data: { branchId, company, inventoryCompany: company, chassisNumber: `${tag}-${company}`,
      name: `Moto de prueba ${company}`, model: "Prueba", brand: "MotoMas", year: 2026, entryDate: new Date() },
  })));

  async function login(role: string) {
    await context.clearCookies();
    await page.goto("/login");
    await page.locator('input[type="email"]').fill(`${tag}-${role}@test.invalid`);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole("button", { name: "Ingresar", exact: true }).click();
    await page.waitForURL(/\/panel\//, { timeout: 120_000 });
  }

  await login("inventariante");
  const pool = page.locator("form").filter({ has: page.getByRole("button", { name: "Guardar cambio de inventario" }) });
  await pool.getByLabel("Unidad disponible").selectOption(units[0].id);
  await pool.getByLabel("Inventario de destino").selectOption("GM_MOTOS");
  await pool.getByLabel("Motivo del cambio").fill("Prueba de transferencia");
  await pool.getByRole("button", { name: "Guardar cambio de inventario" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Inventario actualizado" })).toBeVisible();
  const moved = await db.motorcycleUnit.findUniqueOrThrow({ where: { id: units[0].id } });
  expect(moved.company).toBe("MOTOMAS");
  expect(moved.inventoryCompany).toBe("GM_MOTOS");
  expect(moved.chassisNumber).toBe(units[0].chassisNumber);

  await login("vendedor");
  await page.goto(`/panel/clientes/${customerId}`);
  const requestForm = page.locator("#facturacion-moto");
  for (const unit of units) {
    await requestForm.getByLabel("Expediente", { exact: true }).selectOption(sellerFileId);
    await requestForm.getByLabel("Moto y VIN").selectOption(unit.id);
    await requestForm.getByRole("checkbox", { name: "Casco", exact: true }).check();
    await requestForm.getByRole("button", { name: "Generar solicitud de facturación" }).click();
    await expect(requestForm.getByText("Solicitud enviada a Caja.", { exact: true })).toBeVisible();
  }
  await login("cajero");
  await page.goto("/panel/caja/facturacion");
  const moto = page.locator("details").filter({ has: page.locator("summary").filter({ hasText: units[0].chassisNumber }) });
  await moto.locator("summary").click();
  await moto.getByLabel("Precio neto antes de IVA").fill("1200.00");
  await moto.getByLabel("IVA", { exact: true }).fill("0.00");
  await moto.getByRole("button", { name: "Preparar factura" }).click();
  await expect(page).toHaveURL(/documento=/);
  const draft = await db.motorcycleBillingRequest.findUniqueOrThrow({ where: { activeUnitId: units[0].id } });
  expect(draft.status).toBe("DRAFT");
  expect((await db.motorcycleUnit.findUniqueOrThrow({ where: { id: units[0].id } })).status).toBe("AVAILABLE");
  const issue = page.getByRole("button", { name: "Emitir", exact: true });
  await issue.click();
  await expect(page.getByText(/mapeo|regla contable/i).filter({ visible: true }).last()).toBeVisible();
  expect((await db.motorcycleUnit.findUniqueOrThrow({ where: { id: units[0].id } })).status).toBe("AVAILABLE");
  await db.accountMappingSet.create({ data: { ...mapping, rules: { create: {
    event: "CAJA_FACTURA", component: "SUBTOTAL", debitAccountId: debit.id, creditAccountId: credit.id,
  } } } });
  await issue.click();
  await expect(page.getByText("Factura emitida · baja registrada", { exact: true })).toBeVisible();
  const issued = await db.motorcycleUnit.findUniqueOrThrow({ where: { id: units[0].id } });
  expect(issued.status).toBe("SOLD");
  expect(issued.exitDate).not.toBeNull();
  expect(await db.inventoryMovement.count({ where: { motorcycleUnitId: issued.id, type: "VENTA" } })).toBe(1);
  const postings = await db.postingRecord.findMany({
    where: { sourceType: "CASH_DOCUMENT", sourceId: draft.cashDocumentId! },
    include: { journalEntry: { include: { lines: true } } },
  });
  expect(postings).toHaveLength(1);
  const lines = postings[0].journalEntry.lines;
  expect(lines.reduce((sum, line) => sum + Number(line.debit), 0)).toBe(1200);
  expect(lines.reduce((sum, line) => sum + Number(line.credit), 0)).toBe(1200);
  const gm = page.locator("details").filter({ has: page.locator("summary").filter({ hasText: units[1].chassisNumber }) });
  await gm.locator("summary").click();
  await gm.getByRole("button", { name: "Emitir constancia provisional" }).click();
  const link = gm.getByRole("link", { name: "Descargar constancia provisional" });
  await expect(link).toBeVisible();
  const pdf = await page.request.get((await link.getAttribute("href"))!);
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
  const provisional = await db.motorcycleBillingRequest.findUniqueOrThrow({ where: { activeUnitId: units[1].id } });
  expect(provisional.cashDocumentId).toBeNull();
  expect((await db.motorcycleUnit.findUniqueOrThrow({ where: { id: units[1].id } })).status).toBe("AVAILABLE");
});
