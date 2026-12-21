import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Prisma, type AccountingEventType, type AccountingEventComponent, type AccountType } from "@prisma/client";
import { PDFDocument } from "pdf-lib";

import { GET } from "@/app/api/finance/crm-document/[id]/route";
import { createPosSessionToken, createSessionToken, POS_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/server/auth/session";
import { cancelCashDocumentAction, issueCashDocumentAction } from "@/server/caja/actions";
import { getPrisma } from "@/server/db/prisma";
import { retryOperationalPosting, reverseMotorcycleDeliveryAction } from "@/server/finance/automation/actions";
import { getReceivablePartyPosition } from "@/server/finance/receivables/service";
import { createDocument as createReceivable } from "@/server/finance/receivables/repository";
import { officialCurrencyConversion } from "@/server/finance/official-exchange";
import { createSale, markSaleDelivered } from "@/server/operations/actions";
import { checkoutPosSaleAction, receivePosPurchaseOrderAction, returnPosPurchaseOrderAction } from "@/server/pos/actions";
import { closePosCashShiftAction } from "@/server/pos/cash-actions";
import { returnPosSaleAction } from "@/server/pos/return-actions";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/motomas_finance_test");
const db = getPrisma();
const tag = `erp-${randomUUID().slice(0, 12)}`;
const date = new Date();
const policy = await db.crmFinancePolicy.findUnique({ where: { id: "main" } });
assert.ok(!policy || policy.functionalCurrency === "NIO", "El smoke requiere una base de prueba con moneda funcional NIO.");
if (!policy) await db.crmFinancePolicy.create({ data: { companyName: "MotoMas prueba", taxId: tag, functionalCurrency: "NIO" } });

const branch = await db.branch.create({ data: { code: tag, name: `Sucursal de prueba ${tag}` } });
const admin = await db.user.create({ data: { email: `${tag}@test.invalid`, name: "Administrador de prueba", role: "ADMIN", passwordHash: "smoke", branchId: branch.id } });
const customer = await db.customer.create({ data: { name: "Cliente Ñandú", phone: "88887777", phoneNormalized: "88887777", branchId: branch.id } });
const payer = await db.thirdParty.create({ data: { name: "Financiera de prueba", type: "CLIENTE", branchId: branch.id } });
const account = (suffix: string, type: AccountType, nature: "DEUDORA" | "ACREEDORA") => db.chartAccount.create({ data: {
  code: `${tag}-${suffix}`, name: `${suffix} · Prueba`, type, nature, origin: "EMPRESA", effectiveFrom: new Date("2020-01-01"),
} });
const [ar, inventory, expense, revenue, tax, cash, bridge] = await Promise.all([
  account("CxC", "ACTIVO", "DEUDORA"), account("Inventario", "ACTIVO", "DEUDORA"), account("Costo", "COSTO", "DEUDORA"),
  account("Ingreso", "INGRESO", "ACREEDORA"), account("IVA", "PASIVO", "ACREEDORA"), account("Caja", "ACTIVO", "DEUDORA"),
  account("Puente", "ACTIVO", "DEUDORA"),
]);
const set = await db.accountMappingSet.create({ data: {
  code: tag, version: 1, name: tag, status: "ACTIVO", branchId: branch.id, branchKey: branch.id, activeBranchKey: branch.id,
  effectiveFrom: new Date("2020-01-01"), createdByUserId: admin.id, activatedByUserId: admin.id, activatedAt: date,
} });
const mapping = (event: AccountingEventType, component: AccountingEventComponent, debit: string, credit: string) => ({
  event, component, debitAccountId: debit, creditAccountId: credit, setId: set.id,
});
await db.accountMappingRule.createMany({ data: [
  mapping("VENTA_MOTO_ENTREGA", "SUBTOTAL", ar.id, revenue.id), mapping("VENTA_MOTO_ENTREGA", "IMPUESTO", ar.id, tax.id),
  mapping("VENTA_MOTO_ENTREGA", "COSTO_VENTA", expense.id, inventory.id),
  mapping("POS_VENTA", "SUBTOTAL", bridge.id, revenue.id), mapping("POS_VENTA", "IMPUESTO", bridge.id, tax.id),
  mapping("POS_VENTA", "PAGO_EFECTIVO", cash.id, bridge.id), mapping("POS_DEVOLUCION", "SUBTOTAL", revenue.id, cash.id),
  mapping("POS_DEVOLUCION", "IMPUESTO", tax.id, cash.id),
] });
const rule = await db.crmTaxRule.create({ data: {
  code: tag, name: "IVA prueba", regime: policy?.taxRegime ?? "Prueba", rate: 15,
  debitAccountId: ar.id, creditAccountId: tax.id, effectiveFrom: new Date("2020-01-01"), evidence: "Prueba local", createdById: admin.id,
} });
const createUnit = (suffix: string) => db.motorcycleUnit.create({ data: {
  branchId: branch.id, name: "Moto de prueba", brand: "Prueba", model: "01", year: 2026,
  chassisNumber: `${tag}-${suffix}`, engineNumber: "MOTOR-QA", entryDate: date, acquisitionCost: 40, acquisitionCurrency: "NIO",
} });
const unit = await createUnit("A");
const cookie = await createSessionToken({ uid: admin.id, role: "Administrador", roleEnum: "ADMIN", email: admin.email,
  name: admin.name, branchId: "all", branchName: "Global", sessionVersion: 0 });
const cookies: Record<string, string> = { [SESSION_COOKIE_NAME]: cookie };
Object.assign(globalThis, { __motomasSmokeCookies: cookies });

function unwrap<T>(result: { ok: true } & T | { ok: false; error: string }): T {
  if (!result.ok) throw new Error(result.error);
  return result;
}

async function balance(key: string) {
  const job = await db.operationalPosting.findUniqueOrThrow({ where: { key }, include: {
    postingRecord: { include: { journalEntry: { include: { lines: true } } } },
  } });
  assert.equal(job.status, "POSTED");
  const entry = job.postingRecord?.journalEntry;
  assert.ok(entry?.lines.length);
  const lines = entry.lines;
  assert.ok(lines.reduce((sum, line) => sum.plus(line.debit).minus(line.credit), new Prisma.Decimal(0)).isZero());
  return entry;
}

try {
  const historical = officialCurrencyConversion(new Prisma.Decimal(100), "USD", "NIO", new Date("2026-12-21T12:00:00Z"));
  assert.equal(historical?.exchangeRate.toFixed(4), "36.6243");
  assert.equal(historical?.functionalTotal.toFixed(2), "3662.43");
  assert.equal(officialCurrencyConversion(new Prisma.Decimal(100), "USD", "NIO", new Date("2099-01-01T12:00:00Z")), null);
  process.env.ENABLE_AUTO_POSTING = "true";
  process.env.AUTO_POSTING_MODE = "preview";
  const missingTerms = await createSale({ customerId: customer.id, motorcycleUnitId: unit.id, type: "CONTADO" });
  assert.ok(!missingTerms.ok && missingTerms.error.includes("condiciones financieras"));
  assert.equal((await db.motorcycleUnit.findUniqueOrThrow({ where: { id: unit.id } })).status, "AVAILABLE");
  const sale = unwrap<{ saleId: string }>(await createSale({ customerId: customer.id, motorcycleUnitId: unit.id,
    type: "FINANCIAMIENTO_EXTERNO", financialTerms: { subtotal: "100", currency: "NIO", taxRuleId: rule.id, payerThirdPartyId: payer.id, dueDate: "2099-12-31" },
  }));
  const key = `MOTO_SALE:${sale.saleId}`;
  const captured = await db.operationalPosting.findUniqueOrThrow({ where: { key } });
  assert.equal(captured.status, "PREVIEW");
  unwrap(await markSaleDelivered({ saleId: sale.saleId }));
  assert.equal(await db.postingRecord.count({ where: { branchId: branch.id } }), 0);
  assert.equal(await db.receivableDocument.count({ where: { branchId: branch.id } }), 0);
  assert.equal((await db.motorcycleUnit.findUniqueOrThrow({ where: { id: unit.id } })).status, "DELIVERED");

  process.env.AUTO_POSTING_MODE = "strict";
  await Promise.all([retryOperationalPosting(key), retryOperationalPosting(key)]).then((results) => results.forEach(unwrap));
  const entry = await balance(key);
  assert.equal(await db.postingRecord.count({ where: { idempotencyKey: key } }), 1);
  const debt = await db.receivableDocument.findFirstOrThrow({ where: { accountingDocumentId: entry.accountingDocumentId }, include: { crmHistoricalBasis: true } });
  assert.equal(debt.thirdPartyId, payer.id);
  assert.equal(debt.customerId, null);
  assert.equal(debt.originalAmount.toFixed(2), "115.00");
  assert.equal(debt.crmHistoricalBasis?.carryingAmount.toFixed(2), "115.00");
  assert.ok(entry.lines.some((line) => line.accountId === expense.id && line.debit.equals(40)));
  console.log("OK venta moto → vista previa → entrega → CxC de la financiera y asiento cuadrado sin duplicados");

  const operator = await db.posOperator.create({ data: { username: tag, passwordHash: "smoke", userId: admin.id, branchId: branch.id } });
  cookies[POS_SESSION_COOKIE_NAME] = await createPosSessionToken({ operatorId: operator.id, auditUserId: admin.id, username: operator.username,
    branchId: branch.id, branchCode: branch.code, branchName: branch.name, sessionVersion: operator.sessionVersion });
  const warehouse = await db.posWarehouse.create({ data: { branchId: branch.id, code: tag, name: "Bodega de prueba" } });
  const product = await db.posProduct.create({ data: { sku: tag, name: "Repuesto de prueba", unitPrice: 100, defaultTaxRate: 15 } });
  await db.posInventory.create({ data: { warehouseId: warehouse.id, productId: product.id, quantity: 5 } });
  const shift = await db.posCashShift.create({ data: { branchId: branch.id, operatorId: operator.id, openedByUserId: admin.id, openingFloat: 500 } });
  const checkout = { idempotencyKey: randomUUID(), warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 1, unitPrice: 100, tax: 15 }], payments: [{ method: "EFECTIVO", amount: 115 }] };
  const posSale = unwrap<{ saleId: string }>(await checkoutPosSaleAction(checkout));
  assert.equal(unwrap<{ saleId: string }>(await checkoutPosSaleAction(checkout)).saleId, posSale.saleId);
  assert.equal((await checkoutPosSaleAction({ ...checkout, notes: "Contenido distinto" })).ok, false);
  const otherCashier = await db.user.create({ data: { email: `${tag}-cashier@test.invalid`, name: "Cajero de prueba",
    role: "CAJERO", passwordHash: "smoke", branchId: branch.id } });
  const other = await db.posOperator.create({ data: { username: `${tag}-replay`, passwordHash: "smoke", userId: otherCashier.id, branchId: branch.id } });
  const originalPosCookie = cookies[POS_SESSION_COOKIE_NAME];
  cookies[POS_SESSION_COOKIE_NAME] = await createPosSessionToken({ operatorId: other.id, auditUserId: otherCashier.id, username: other.username,
    branchId: branch.id, branchCode: branch.code, branchName: branch.name, sessionVersion: other.sessionVersion });
  const unauthorizedReplay = await checkoutPosSaleAction(checkout);
  assert.ok(!unauthorizedReplay.ok && unauthorizedReplay.error.includes("clave de reintento"));
  cookies[POS_SESSION_COOKIE_NAME] = originalPosCookie;
  assert.equal((await checkoutPosSaleAction({ ...checkout, idempotencyKey: randomUUID(),
    lines: [{ ...checkout.lines[0], tax: 0 }], payments: [{ method: "EFECTIVO", amount: 100 }],
  })).ok, false);
  const posEntry = await balance(`POS_SALE:${posSale.saleId}`);
  const item = await db.posSaleItem.findFirstOrThrow({ where: { saleId: posSale.saleId } });
  const refund = { idempotencyKey: randomUUID(), saleId: posSale.saleId, warehouseId: warehouse.id, reason: "Devolución de prueba", lines: [{ saleItemId: item.id, quantity: 1 }] };
  const returned = unwrap<{ returnId: string }>(await returnPosSaleAction(refund));
  assert.equal(unwrap<{ returnId: string }>(await returnPosSaleAction(refund)).returnId, returned.returnId);
  const reverse = await balance(`POS_RETURN:${returned.returnId}`);
  for (const id of [cash.id, revenue.id, tax.id, bridge.id]) {
    const net = (lines: typeof reverse.lines) => lines.filter(({ accountId }) => accountId === id)
      .reduce((sum, line) => sum.plus(line.debit).minus(line.credit), new Prisma.Decimal(0));
    assert.ok(net(posEntry.lines).plus(net(reverse.lines)).equals(0));
  }
  const rollbackSale = unwrap<{ saleId: string }>(await checkoutPosSaleAction({ ...checkout, idempotencyKey: randomUUID() }));
  const rollbackItem = await db.posSaleItem.findFirstOrThrow({ where: { saleId: rollbackSale.saleId } });
  process.env.ENABLE_AUTO_POSTING = "false";
  const rollbackReturn = unwrap<{ returnId: string }>(await returnPosSaleAction({
    ...refund, idempotencyKey: randomUUID(), saleId: rollbackSale.saleId, lines: [{ saleItemId: rollbackItem.id, quantity: 1 }],
  }));
  const rollbackKey = `POS_RETURN:${rollbackReturn.returnId}`;
  assert.equal((await db.operationalPosting.findUniqueOrThrow({ where: { key: rollbackKey } })).status, "PENDING_POSTING");
  unwrap(await retryOperationalPosting(rollbackKey));
  await balance(rollbackKey);
  process.env.ENABLE_AUTO_POSTING = "true";
  console.log("OK devolución después de apagar el flag queda registrada y se reprocesa sin afectar ventas");

  const fractional = await db.posProduct.create({ data: { sku: `${tag}-frac`, name: "Redondeo", unitPrice: 34 } });
  await db.posInventory.create({ data: { warehouseId: warehouse.id, productId: fractional.id, quantity: 3 } });
  const discounted = { ...checkout, idempotencyKey: randomUUID(),
    lines: [{ productId: fractional.id, quantity: 3, unitPrice: 34, discount: 1.99, tax: 0 }],
    payments: [{ method: "EFECTIVO", amount: 100.01 }],
  };
  assert.equal((await checkoutPosSaleAction(discounted)).ok, false);
  const partial = unwrap<{ saleId: string }>(await checkoutPosSaleAction({
    ...discounted, pricingOverrideEvidence: "Descuento autorizado en prueba",
  }));
  assert.equal(await db.userAuditLog.count({ where: { action: "POS_PRICING_OVERRIDE", targetId: partial.saleId, actorUserId: admin.id } }), 1);
  const partialItem = await db.posSaleItem.findFirstOrThrow({ where: { saleId: partial.saleId } });
  let refunded = new Prisma.Decimal(0);
  for (let part = 0; part < 3; part++) {
    const response = unwrap<{ cashRefunded: number; returnId: string }>(await returnPosSaleAction({
      ...refund, idempotencyKey: randomUUID(), saleId: partial.saleId, lines: [{ saleItemId: partialItem.id, quantity: 1 }],
    }));
    refunded = refunded.plus(response.cashRefunded);
    await balance(`POS_RETURN:${response.returnId}`);
  }
  assert.equal(refunded.toFixed(2), "100.01");
  unwrap(await closePosCashShiftAction({ shiftId: shift.id, countedCash: 500 }));
  assert.equal((await db.operationalPosting.findUniqueOrThrow({ where: { key: `POS_SHIFT_CLOSE:${shift.id}` } })).status, "NO_MOVEMENT");
  console.log("OK venta y devolución POS con reverso neto, reintentos y arqueo cuadrado sin asiento en cero");

  const supplier = await db.thirdParty.create({ data: { name: "Proveedor POS", type: "PROVEEDOR", branchId: branch.id } });
  const purchase = await db.posPurchaseOrder.create({ data: {
    orderNumber: `OC-${tag}`, branchId: branch.id, supplierId: supplier.id, status: "APROBADA", createdByUserId: admin.id,
    subtotal: 30, total: 30, items: { create: [{ productId: product.id, quantity: 3, unitCost: 10, total: 30 }] },
  }, include: { items: true } });
  const receipt = { receiptId: randomUUID(), orderId: purchase.id, warehouseId: warehouse.id, lines: [{ itemId: purchase.items[0].id, quantity: 3 }] };
  assert.equal((await receivePosPurchaseOrderAction(receipt)).ok, false);
  assert.equal((await db.posPurchaseOrderItem.findUniqueOrThrow({ where: { id: purchase.items[0].id } })).receivedQuantity.toNumber(), 0);
  process.env.AUTO_POSTING_MODE = "transition";
  unwrap(await receivePosPurchaseOrderAction(receipt));
  unwrap(await receivePosPurchaseOrderAction(receipt));
  assert.equal((await db.posPurchaseOrderItem.findUniqueOrThrow({ where: { id: purchase.items[0].id } })).receivedQuantity.toNumber(), 3);
  const receiptKey = `POS_RECEIPT:${receipt.receiptId}`;
  assert.equal((await db.operationalPosting.findUniqueOrThrow({ where: { key: receiptKey } })).status, "PENDING_POSTING");
  const payable = await account("CxP", "PASIVO", "ACREEDORA");
  await db.accountMappingRule.create({ data: mapping("POS_RECEPCION", "SUBTOTAL", inventory.id, payable.id) });
  process.env.AUTO_POSTING_MODE = "strict";
  unwrap(await retryOperationalPosting(receiptKey));
  await balance(receiptKey);
  assert.equal((await db.posInventory.findUniqueOrThrow({ where: { warehouseId_productId: { warehouseId: warehouse.id, productId: product.id } } })).quantity.toNumber(), 8);
  const purchaseReturn = { orderId: purchase.id, returnId: randomUUID(), warehouseId: warehouse.id, reason: "Devolución de prueba",
    lines: [{ itemId: purchase.items[0].id, quantity: 1 }] };
  unwrap(await returnPosPurchaseOrderAction(purchaseReturn));
  unwrap(await returnPosPurchaseOrderAction(purchaseReturn));
  assert.equal((await returnPosPurchaseOrderAction({ ...purchaseReturn, reason: "Datos diferentes" })).ok, false);
  assert.equal((await db.posInventory.findUniqueOrThrow({ where: { warehouseId_productId: { warehouseId: warehouse.id, productId: product.id } } })).quantity.toNumber(), 7);
  const vendorReturn = await db.operationalPosting.findFirstOrThrow({ where: { branchId: branch.id, sourceType: "POS_PURCHASE_RETURN" } });
  const supplierReverse = await balance(vendorReturn.key);
  assert.ok(supplierReverse.lines.some((line) => line.accountId === inventory.id && line.credit.equals(10)));
  assert.ok(supplierReverse.lines.some((line) => line.accountId === payable.id && line.debit.equals(10)));
  console.log("OK recepción POS: rechazo atómico estricto, pendiente en transición y reproceso sin duplicar existencias");

  async function checkPdf(id: string, kind: string) {
    const request = new Request(`http://localhost/api/finance/crm-document/${id}?kind=${kind}&format=pdf`);
    const response = await GET(request, { params: Promise.resolve({ id }) });
    assert.equal(response.headers.get("content-type"), "application/pdf");
    const bytes = await response.arrayBuffer();
    assert.ok((await PDFDocument.load(bytes)).getPageCount() > 0);
    if (process.env.ERP_PDF_SMOKE_DIR) {
      await mkdir(process.env.ERP_PDF_SMOKE_DIR, { recursive: true });
      await writeFile(path.join(process.env.ERP_PDF_SMOKE_DIR, `${kind}.pdf`), Buffer.from(bytes));
    }
  }
  await checkPdf(sale.saleId, "delivery");
  const file = await db.customerFile.create({ data: { branchId: branch.id, customerId: customer.id, fileNumber: `EXP-${tag}` } });
  await db.quote.create({ data: { customerFileId: file.id, customerId: customer.id, branchId: branch.id,
    quoteNumber: `COT-${tag}`, motorcycleModel: unit.name, price: 115, currency: "NIO", status: "EMITIDA", issuedAt: date } });
  const reservedUnit = await createUnit("RES");
  const reservation = await db.reservation.create({ data: { branchId: branch.id, customerId: customer.id, sellerId: admin.id,
    reservationNumber: `RES-${tag}`, customerFileId: file.id, motorcycleUnitId: reservedUnit.id, status: "ACTIVA", confirmedAt: date } });
  const paymentRequest = await db.paymentRequest.create({ data: { requestNumber: `PAGO-${tag}`, customerId: customer.id, branchId: branch.id, reservationId: reservation.id,
    purpose: "RESERVA", concept: "Anticipo de prueba", amount: 20, status: "PAGADA", createdById: admin.id, paidAt: date } });
  await checkPdf(file.id, "quote");
  await checkPdf(reservation.id, "reservation");
  const printable = await GET(new Request(`http://localhost/api/finance/crm-document/${file.id}?kind=quote`), { params: Promise.resolve({ id: file.id }) });
  assert.match(await printable.text(), /window\.print\(\)/);

  const reservedSale = unwrap<{ saleId: string }>(await createSale({ customerId: customer.id, motorcycleUnitId: reservedUnit.id,
    reservationId: reservation.id, customerFileId: file.id, type: "CONTADO",
    financialTerms: { subtotal: "100", currency: "NIO", taxRuleId: rule.id, dueDate: "2099-12-31" },
  }));
  const reservedKey = `MOTO_SALE:${reservedSale.saleId}`;
  const pending = await db.operationalPosting.findUniqueOrThrow({ where: { key: reservedKey } });
  assert.equal(pending.status, "PENDING_POSTING");
  assert.match(pending.message ?? "", /Concilia el pago/);
  assert.equal((await markSaleDelivered({ saleId: reservedSale.saleId })).ok, false);

  const deposit = await account("Anticipo", "PASIVO", "ACREEDORA");
  await db.accountMappingRule.createMany({ data: [
    mapping("CAJA_RECIBO", "PAGO_EFECTIVO", cash.id, deposit.id),
    mapping("VENTA_MOTO_ENTREGA", "ABONO_APLICADO", deposit.id, ar.id),
  ] });
  const cashSession = await db.cashSession.create({ data: { branchId: branch.id, cashierId: admin.id } });
  const advance = await db.cashDocument.create({
    data: {
      cashSessionId: cashSession.id, branchId: branch.id, customerId: customer.id, issuedByUserId: admin.id,
      reservationId: reservation.id, type: "RECIBO", concept: "Anticipo de reserva", thirdPartyName: customer.name,
      documentNumber: `REC-${tag}`, currency: "NIO", subtotal: 20, total: 20,
      payments: { create: { cashSessionId: cashSession.id, branchId: branch.id, recordedByUserId: admin.id,
        method: "EFECTIVO", amount: 20, currency: "NIO", reference: paymentRequest.requestNumber } },
    },
  });
  unwrap(await issueCashDocumentAction({ documentId: advance.id }));
  unwrap(await markSaleDelivered({ saleId: reservedSale.saleId }));
  const reservedEntry = await balance(reservedKey);
  const reservedDebt = await db.receivableDocument.findFirstOrThrow({ where: { accountingDocumentId: reservedEntry.accountingDocumentId } });
  assert.equal(reservedDebt.customerId, customer.id);
  assert.equal(reservedDebt.originalAmount.toFixed(2), "95.00");
  const cancellation = await cancelCashDocumentAction({ documentId: advance.id, reason: "Prueba de protección del anticipo" });
  assert.ok(!cancellation.ok && cancellation.error.includes("ya está aplicado"));
  await checkPdf(reservedEntry.accountingDocumentId!, "invoice");
  const invoiceHtml = await GET(new Request(`http://localhost/api/finance/crm-document/${reservedEntry.accountingDocumentId}?kind=invoice`),
    { params: Promise.resolve({ id: reservedEntry.accountingDocumentId! }) });
  const invoiceText = await invoiceHtml.text();
  assert.match(invoiceText, /<dt>Total<\/dt><dd>115\.00 NIO<\/dd>/);
  assert.match(invoiceText, /<dt>Anticipo aplicado<\/dt><dd>20\.00 NIO<\/dd>/);
  assert.match(invoiceText, /<dt>Saldo al emitir<\/dt><dd>95\.00 NIO<\/dd>/);
  const reversal = new FormData();
  reversal.set("saleId", reservedSale.saleId);
  reversal.set("physicalReturn", "on");
  reversal.set("reason", "Retorno físico en prueba local");
  const reversalResults = await Promise.all([reverseMotorcycleDeliveryAction(reversal), reverseMotorcycleDeliveryAction(reversal)]);
  const [firstReversal, secondReversal] = reversalResults.map((result) => {
    assert.ok(result.ok);
    return result.data.reversalEntryId;
  });
  assert.equal(firstReversal, secondReversal);
  assert.ok((await db.receivableDocument.findUniqueOrThrow({ where: { id: reservedDebt.id } })).cancelledAt);
  assert.equal((await db.motorcycleUnit.findUniqueOrThrow({ where: { id: reservedUnit.id } })).status, "SOLD");
  unwrap(await markSaleDelivered({ saleId: reservedSale.saleId }));
  await balance(reservedKey);
  assert.equal(await db.postingRecord.count({ where: { activeIdempotencyKey: reservedKey } }), 1);
  const position = await getReceivablePartyPosition({ customerId: customer.id });
  assert.ok(position.ok);
  assert.equal(position.data.functionalOutstanding?.amount, "95.00");
  await db.$transaction(async (tx) => {
    const foreignInvoice = await tx.accountingDocument.create({ data: {
      branchId: branch.id, customerId: customer.id, thirdPartyName: customer.name,
      documentNumber: `USD-${tag}`, type: "FACTURA", status: "CONTABILIZADO", origin: "CONTABILIDAD",
      concept: "Base histórica de prueba", subtotal: 100, total: 100, currency: "USD", createdByUserId: admin.id, documentDate: date,
    } });
    const foreignDebt = await createReceivable(tx, {
      origin: "CONTABILIDAD", accountingDocumentId: foreignInvoice.id, branchId: branch.id,
      customerId: customer.id, partyName: customer.name, documentNumber: foreignInvoice.documentNumber,
      issuedAt: date, originalAmount: foreignInvoice.total, currency: "USD", createdByUserId: admin.id,
    });
    await tx.crmReceivableBasis.create({ data: {
      receivableId: foreignDebt.id, accountId: ar.id, currency: "USD", exchangeRate: "36.6243",
      carryingAmount: "3662.43", asOf: date, evidence: "Tasa histórica sintética", approvedById: admin.id,
    } });
  });
  const mixed = await getReceivablePartyPosition({ customerId: customer.id });
  assert.ok(mixed.ok);
  assert.equal(mixed.data.outstandingBalance, null);
  assert.equal(mixed.data.byCurrency.length, 2);
  assert.equal(mixed.data.functionalOutstanding?.amount, "3757.43");
  console.log("OK cartera por moneda y valor funcional con base histórica");
  console.log("OK anticipo de reserva conciliado, protegido y aplicado una sola vez a la factura y CxC del cliente");

  const seller = await db.user.create({ data: { email: `${tag}-seller@test.invalid`, name: "Vendedor de prueba", role: "VENDEDOR", passwordHash: "smoke", branchId: branch.id } });
  cookies[SESSION_COOKIE_NAME] = await createSessionToken({ uid: seller.id, role: "Vendedor", roleEnum: "VENDEDOR", email: seller.email,
    name: seller.name, branchId: branch.code as never, branchName: branch.name, sessionVersion: 0 });
  const outOfScope = await GET(new Request(`http://localhost/api/finance/crm-document/${file.id}?kind=quote&format=pdf`), { params: Promise.resolve({ id: file.id }) });
  assert.equal(outOfScope.status, 404);
  const forbidden = await GET(new Request(`http://localhost/api/finance/crm-document/${entry.accountingDocumentId}?kind=invoice&format=pdf`), { params: Promise.resolve({ id: entry.accountingDocumentId! }) });
  assert.equal(forbidden.status, 403);
  delete cookies[SESSION_COOKIE_NAME];
  const rejected = await GET(new Request(`http://localhost/api/finance/crm-document/${sale.saleId}?kind=delivery&format=pdf`), { params: Promise.resolve({ id: sale.saleId }) });
  assert.equal(rejected.status, 403);
  console.log("OK factura, acta, cotización y reserva en PDF y descarga rechazada sin permiso");

  cookies[SESSION_COOKIE_NAME] = cookie;
  process.env.ENABLE_AUTO_POSTING = "false";
  const second = unwrap<{ saleId: string }>(await createSale({ customerId: customer.id, motorcycleUnitId: (await createUnit("OFF")).id, type: "CONTADO" }));
  unwrap(await markSaleDelivered({ saleId: second.saleId }));
  assert.equal(await db.operationalPosting.count({ where: { key: `MOTO_SALE:${second.saleId}` } }), 0);
  assert.equal(await db.receivableDocument.count({ where: { branchId: branch.id, cancelledAt: null } }), 3);
  console.log("OK bandera apagada mantiene operación y registros previamente contabilizados");
} finally {
  await db.$disconnect();
}
