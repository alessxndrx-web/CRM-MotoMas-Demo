import assert from "node:assert/strict";
import { getPrisma } from "@/server/db/prisma";
import { roleEnumToSpanish, type UserRoleEnum } from "@/server/auth/roles";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/server/auth/session";
import {
  createTransfer,
  approveTransfer,
  dispatchTransfer,
  receiveTransfer,
  cancelTransfer,
  findTransferUnits,
  createSale,
  createReservation,
} from "@/server/operations/actions";
import { registerEgress } from "@/server/inventory/actions";
import { listTransfers } from "@/server/operations/queries";
if (process.env.DATABASE_URL !== "postgresql://crm@127.0.0.1:55689/crmtest")
  throw Error("crmtest only");
const db = getPrisma();
const tag = crypto.randomUUID().slice(0, 8);
const branch = (code: string) =>
  db.branch.create({ data: { name: tag + code, code: tag + code } });
const a = await branch("A"),
  b = await branch("B"),
  c = await branch("C");
const user = (branchId: string, role: UserRoleEnum = "LIDER_VENTAS") =>
  db.user.create({
    data: {
      role,
      branchId,
      email: crypto.randomUUID() + "@example.invalid",
      passwordHash: "disabled",
      name: tag + role,
    },
  });
const ua = await user(a.id),
  ub = await user(b.id),
  uc = await user(c.id),
  seller = await user(a.id, "VENDEDOR");
async function login(u: typeof ua) {
  const token = await createSessionToken({
    uid: u.id,
    email: u.email,
    name: u.name,
    role: roleEnumToSpanish[u.role],
    roleEnum: u.role,
    branchId: a.code as never,
    branchName: a.name,
  });
  Object.assign(globalThis, {
    __motomasSmokeCookies: { [SESSION_COOKIE_NAME]: token },
  });
}
const moto = () =>
  db.motorcycleUnit.create({
    data: {
      branchId: a.id,
      name: tag,
      brand: "Test",
      model: "Demo",
      year: 2026,
      chassisNumber: crypto.randomUUID(),
      entryDate: new Date(),
    },
  });
const m = await moto();
const req = {
  motorcycleUnitId: m.id,
  originBranchCode: a.code,
  destinationBranchCode: b.code,
  reason: "Reposición",
};
const customer = await db.customer.create({
  data: { branchId: a.id, name: tag, phone: tag, phoneNormalized: tag },
});
const commercial = { customerId: customer.id, motorcycleUnitId: m.id };
const unit = () => db.motorcycleUnit.findUniqueOrThrow({ where: { id: m.id } });
const egress = () =>
  registerEgress({
    unitId: m.id,
    reason: "OTHER",
    exitDate: "",
    notes: "test",
  });
const once = async (fn: () => Promise<{ ok: boolean }>) =>
  assert.equal((await Promise.all([fn(), fn()])).filter((r) => r.ok).length, 1);
try {
  await login(uc);
  assert(!(await createTransfer(req)).ok);
  await login(seller);
  assert.equal((await findTransferUnits(b.code, "")).length, 0);
  await login(ub);
  assert.equal((await findTransferUnits(a.code, m.chassisNumber))[0].id, m.id);
  const requests = await Promise.all([
    createTransfer(req),
    createTransfer(req),
  ]);
  assert.equal(requests.filter((r) => r.ok).length, 1);
  const order = requests.find((r) => r.ok);
  assert(order?.ok);
  const t = { transferId: order.transferId };
  assert(!(await approveTransfer(t)).ok);
  assert(!(await receiveTransfer(t)).ok);
  await login(uc);
  assert(!(await cancelTransfer({ ...t, notes: "otra sede" })).ok);
  assert.equal(
    (await listTransfers({ level: "branch", branchCode: c.code })).length,
    0,
  );
  await login(seller);
  assert(!(await approveTransfer(t)).ok);
  await login(ua);
  await once(() => approveTransfer(t));
  assert(!(await createSale({ ...commercial, type: "CONTADO" })).ok);
  assert(!(await createReservation(commercial)).ok);
  assert(!(await egress()).ok);
  assert.equal((await unit()).status, "AVAILABLE");
  console.log("PASS solicitud doble, alcance y bloqueo comercial");
  await login(ub);
  assert(!(await dispatchTransfer(t)).ok);
  await login(ua);
  await once(() => dispatchTransfer(t));
  assert.equal((await unit()).status, "IN_TRANSFER");
  assert.equal((await unit()).branchId, a.id);
  assert(!(await receiveTransfer(t)).ok);
  assert(!(await egress()).ok);
  assert(!(await cancelTransfer({ ...t, notes: "en ruta" })).ok);
  await login(uc);
  assert(!(await receiveTransfer(t)).ok);
  await login(ub);
  await once(() => receiveTransfer(t));
  assert.equal((await unit()).branchId, b.id);
  assert.equal((await unit()).status, "AVAILABLE");
  const events = await db.inventoryMovement.findMany({
    where: { motorcycleUnitId: m.id },
  });
  assert.equal(events.length, 2);
  assert(
    events.some(
      (x) =>
        x.type === "TRASLADO_ENTRADA" &&
        x.createdByUserId === ub.id &&
        x.branchId === b.id,
    ),
  );
  assert(
    events.some(
      (x) =>
        x.type === "TRASLADO_SALIDA" &&
        x.createdByUserId === ua.id &&
        x.branchId === a.id,
    ),
  );
  console.log("PASS doble despacho y recepción, dos movimientos exactos");
  const m2 = await moto();
  const r = await createTransfer({ ...req, motorcycleUnitId: m2.id });
  assert(r.ok);
  await login(ua);
  assert(
    (await cancelTransfer({ transferId: r.transferId, notes: "Falta en piso" }))
      .ok,
  );
  assert(!(await approveTransfer({ transferId: r.transferId })).ok);
  const out = await createTransfer({ ...req, motorcycleUnitId: m2.id });
  assert(out.ok);
  const race = await Promise.all([
    createReservation({ ...commercial, motorcycleUnitId: m2.id }),
    approveTransfer({ transferId: out.transferId }),
  ]);
  assert.equal(race.filter((x) => x.ok).length, 1);
  const m3 = await moto();
  assert(
    (await createReservation({ ...commercial, motorcycleUnitId: m3.id })).ok,
  );
  assert(!(await createTransfer({ ...req, motorcycleUnitId: m3.id })).ok);
  console.log(
    "PASS rechazo, salida iniciada en origen, carrera contra reserva y pago pendiente",
  );
} finally {
  await db.$disconnect();
}
