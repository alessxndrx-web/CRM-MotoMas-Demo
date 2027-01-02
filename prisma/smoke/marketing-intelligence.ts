import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { getPrisma } from "@/server/db/prisma";
import { getMotorcycleAttribution } from "@/server/marketing/intelligence";

const url = new URL(process.env.DATABASE_URL ?? "");
if (!["localhost", "127.0.0.1"].includes(url.hostname) || url.pathname !== "/marketing_crm_test") {
  throw new Error("Use la base local aislada marketing_crm_test.");
}
const db = getPrisma();
const tag = "SMOKE-MI-" + randomUUID();
const seller = await db.user.findFirstOrThrow({ select: { id: true } });
const branch = await db.branch.create({ data: { code: tag, name: tag } });
const customer = await db.customer.create({
  data: { name: "Persona ficticia", phone: "50000000", phoneNormalized: "50550000000", branchId: branch.id },
});
async function sale(suffix: string, leadId: string | null, currency = "USD") {
  const unit = await db.motorcycleUnit.create({
    data: {
      branchId: branch.id, name: tag, brand: "Demo", model: "M1", year: 2027,
      chassisNumber: tag + suffix, entryDate: new Date(),
      acquisitionCost: 700, acquisitionCurrency: "USD",
    },
  });
  const file = leadId ? await db.customerFile.create({
    data: { fileNumber: tag + suffix, customerId: customer.id, branchId: branch.id, leadId },
  }) : null;
  await db.sale.create({
    data: {
      saleNumber: tag + suffix, customerId: customer.id, customerFileId: file?.id ?? null,
      motorcycleUnitId: unit.id, branchId: branch.id, sellerId: seller.id,
      financeTerms: { create: { currency, subtotal: 1000, tax: 150, total: 1150, payerName: "Demo" } },
    },
  });
}

try {
  const lead = await db.lead.create({ data: {
    trackingCode: tag, name: "Persona ficticia", phone: "50000000", branchId: branch.id, customerId: customer.id,
    metaLeadgenId: tag, metaAdId: "100", metaCampaignId: "200",
  } });
  const estimate = await db.lead.create({ data: {
    trackingCode: tag + "-utm", name: "Persona ficticia", phone: "50000000", branchId: branch.id,
    customerId: customer.id, utmCampaign: "ficticia",
  } });
  await sale("-meta", lead.id);
  await sale("-utm", estimate.id, "NIO");
  await sale("-unknown", null);

  const scoped = await getMotorcycleAttribution({ level: "branch", branchCode: branch.code }, "ULTIMOS_30D", true);
  assert.equal(scoped.length, 3);
  assert.ok(scoped.every((row) => row.sales === 1 && row.revenue === null && row.margin === null));
  const global = await getMotorcycleAttribution({ level: "global" }, "ULTIMOS_30D", true);
  const exact = global.find((row) => row.attribution === "determinista" && row.currency === "USD");
  const estimated = global.find((row) => row.attribution === "estimada" && row.currency === "NIO");
  assert.deepEqual([exact?.revenue, exact?.margin], ["1000.00", "300.00"]);
  assert.equal(estimated?.margin, null);
  assert.deepEqual(await getMotorcycleAttribution({ level: "none" }, "ULTIMOS_30D", true), []);
  console.log("OK — atribución Meta, UTM, venta sin lead, moneda no comparable y alcance de sucursal.");
} finally {
  const sales = await db.sale.findMany({ where: { branchId: branch.id }, select: { id: true } });
  await db.motorcycleSaleFinance.deleteMany({ where: { saleId: { in: sales.map(({ id }) => id) } } });
  await db.sale.deleteMany({ where: { branchId: branch.id } });
  await db.customerFile.deleteMany({ where: { branchId: branch.id } });
  await db.lead.deleteMany({ where: { branchId: branch.id } });
  await db.motorcycleUnit.deleteMany({ where: { branchId: branch.id } });
  await db.customer.delete({ where: { id: customer.id } });
  await db.branch.delete({ where: { id: branch.id } });
  await db.$disconnect();
}
