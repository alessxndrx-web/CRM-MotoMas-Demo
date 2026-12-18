import { chromium } from "@playwright/test";
import { getPrisma } from "@/server/db/prisma";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/server/auth/session";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
if (process.env.DATABASE_URL !== "postgresql://crm@127.0.0.1:55689/crmtest")
  throw Error("Test DB only");
delete process.env.WHATSAPP_SEND_ENABLED;
const root = "http://127.0.0.1:56341";
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    "56341",
  ],
  { stdio: "inherit" },
);
const db = getPrisma();
try {
  const tag = crypto.randomUUID().slice(0, 8);
  async function setup(code: string) {
    const branch = await db.branch.create({
      data: { code: tag + code, name: tag + code },
    });
    const u = await db.user.create({
      data: {
        name: branch.name,
        email: branch.name + "@example.invalid",
        passwordHash: "disabled",
        role: "LIDER_VENTAS",
        branchId: branch.id,
      },
    });
    const token = await createSessionToken({
      uid: u.id,
      name: u.name,
      email: u.email,
      role: "Líder de Ventas",
      roleEnum: "LIDER_VENTAS",
      branchId: branch.code as never,
      branchName: branch.name,
    });
    return { branch, token };
  }
  const a = await setup("A"),
    b = await setup("B");
  const m = await db.motorcycleUnit.create({
    data: {
      branchId: a.branch.id,
      name: tag,
      brand: "Moto",
      model: "Demo",
      year: 2026,
      chassisNumber: crypto.randomUUID(),
      entryDate: new Date(),
    },
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
  });
  try {
    for (let i = 0; i < 50; i++) {
      try {
        if ((await fetch(root + "/login")).ok) break;
      } catch {
        if (i === 49) throw Error("No server");
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    page.setDefaultTimeout(12000);
    async function open(token: string) {
      await page
        .context()
        .addCookies([{ name: SESSION_COOKIE_NAME, value: token, url: root }]);
      await page.goto(root + "/panel/traslados", { waitUntil: "networkidle" });
      console.log(new URL(page.url()).pathname);
    }
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    await open(b.token);
    await click("Solicitar moto");
    await page
      .getByRole("combobox", { name: "Origen" })
      .selectOption(a.branch.code);
    await page.locator('select[name="moto"]').selectOption(m.id);
    await page.locator('[name="reason"]').fill("Abastecimiento");
    await click("Registrar solicitud");
    await page.getByText(/Solicitud TRA-.*registrada/).waitFor();
    assert.equal(
      await page.getByText("Aceptar extracción", { exact: true }).count(),
      0,
    );
    await page.setViewportSize({ width: 1360, height: 900 });
    await open(a.token);
    await click("Aceptar extracción");
    await click("Confirmar");
    await page.getByText(/Extracción autorizada/).waitFor();
    await click("Confirmar despacho");
    await click("Confirmar");
    await page.getByText(/Moto en tránsito/).waitFor();
    await open(b.token);
    await click("Recibir moto");
    await click("Confirmar");
    await page.getByText(/Moto recibida y disponible/).waitFor();
    await page.getByRole("button", { name: /Historial ·/ }).click();
    await page.getByText("Recibido", { exact: true }).waitFor();
    assert.equal(
      (await db.motorcycleUnit.findUniqueOrThrow({ where: { id: m.id } }))
        .branchId,
      b.branch.id,
    );
    console.log(
      "PASS navegador con dos líderes, extracción, despacho, recepción e historial",
    );
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
  await db.$disconnect();
}
