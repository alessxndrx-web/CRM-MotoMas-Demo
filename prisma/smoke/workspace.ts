import assert from "node:assert/strict";
import { getPrisma } from "@/server/db/prisma";
import { roleEnumToSpanish, type UserRoleEnum } from "@/server/auth/roles";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/server/auth/session";
import { getCurrentUserSession } from "@/server/auth/context";
import { createCustomerAction } from "@/server/crm/actions";
import { canAccessCustomerFile } from "@/server/expedientes/queries";
import {
  getCustomerDetail,
  getCustomerFileDetail,
  listCustomersPage,
} from "@/server/crm/queries";
import { planTeam } from "@/server/crm/team";
import { saveDesk } from "@/server/crm/desk";
import { backfill } from "@/server/crm/backfill";
import { collectWhatsAppEvents } from "@/server/whatsapp/payload";
import { ingestInboundMessage } from "@/server/whatsapp/service";
import { manageCrmRecordAction } from "@/server/crm/management-actions";
import { initialFile } from "@/server/crm/initial";

if (process.env.DATABASE_URL !== "postgresql://crm@127.0.0.1:55689/crmtest")
  throw Error("Only disposable crmtest");
delete process.env.WHATSAPP_SEND_ENABLED;
const db = getPrisma();
const tag = crypto.randomUUID().slice(0, 8);
function form(values: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
}
const branch = (code: string) =>
  db.branch.create({ data: { code: tag + code, name: tag + code } });
const a = await branch("a"),
  b = await branch("b");
const user = (role: UserRoleEnum) =>
  db.user.create({
    data: {
      role,
      branchId: a.id,
      name: tag + role,
      email: tag + role + "@example.invalid",
      passwordHash: "disabled",
    },
  });
const admin = await user("ADMIN"),
  seller = await user("VENDEDOR"),
  cc = await user("CALL_CENTER");
async function login(u: typeof admin) {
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
try {
  await login(seller);
  const phone = "8" + String(Math.floor(1000000 + Math.random() * 8999999));
  const input = {
    nombre: tag,
    telefono: phone,
    requestId: crypto.randomUUID(),
    lender: "Credex, Lafise",
    financeNote: "Nota",
  };
  for(const lender of ["", "Otra", "Credex, Credex", "No aplica, IMG"]) {
    assert(!(await createCustomerAction({...input,lender})).ok)
  }
  const [x, y] = await Promise.all([
    createCustomerAction(input),
    createCustomerAction(input),
  ]);
  assert(x.ok && y.ok && x.customerId === y.customerId, "retry");
  const id = x.customerId;
  const read = () =>
    db.customer.findUniqueOrThrow({
      where: { id },
      include: { customerFiles: true, activities: true },
    });
  let c = await read();
  assert.equal(c.customerFiles.length, 1);
  assert.equal(c.customerFiles[0].lender, "Credex, Lafise");
  assert.equal(c.activities.length, 1);
  const file=c.customerFiles[0]
  assert.equal(file.financeStatus,"Por contactar")
  const legacy=await db.customerFile.update({where:{id:file.id},data:{lender:"Financiera histórica"}})
  const deal=form({version:c.updatedAt.toISOString(),file:file.id,fileVersion:legacy.updatedAt.toISOString(),stage:file.commercialStage,lender:"Financiera histórica",financeNote:"Nota",financeStatus:"Por contactar"})
  assert.equal(await saveDesk(id,"deal",deal),"")
  const saved=(await read()).customerFiles[0]
  assert.equal(saved.lender,"Financiera histórica")
  deal.set("fileVersion",saved.updatedAt.toISOString())
  deal.set("lender","No aplica, Flexi")
  assert(await saveDesk(id,"deal",deal))
  deal.set("lender","Mi credito, Flexi")
  assert.equal(await saveDesk(id,"deal",deal),"")
  assert.equal((await read()).customerFiles[0].lender,"Mi credito, Flexi")
  const no=await createCustomerAction({...input,requestId:crypto.randomUUID(),nombre:tag+"no",telefono:"7"+String(Math.floor(1000000+Math.random()*8999999)),lender:"No aplica"})
  assert(no.ok)
  const none=await db.customerFile.findFirstOrThrow({where:{customerId:no.customerId}})
  assert.equal(none.lender,"No aplica")
  assert.equal(none.financeStatus,null)
  console.log("PASS financieras, rechazo de valores contradictorios, conservación histórica, sin seguimiento en No aplica")
  const cedula = "000" + phone + "00Z";
  const update = form({
    version: c.updatedAt.toISOString(),
    cedula,
    address: "Barrio",
  });
  assert.equal(await saveDesk(id, "profile", update), "");
  assert(await saveDesk(id, "profile", update));
  assert.equal(
    (
      await listCustomersPage(
        { level: "personal", userId: seller.id, branchCode: a.code },
        { q: cedula },
      )
    ).rows.length,
    1,
  );
  c = await read();
  assert.equal(c.cedulaNormalized, cedula);
  assert.equal(
    await saveDesk(
      id,
      "task",
      form({
        version: c.updatedAt.toISOString(),
        when: "2030-04-01T12:00",
        text: "Prueba",
        priority: "ALTA",
      }),
    ),
    "",
  );
  const task = (await read()).activities[0];
  const finish = form({
    version: c.updatedAt.toISOString(),
    task: task.id,
    taskVersion: task.updatedAt.toISOString(),
    result: "Listo",
  });
  assert.equal(await saveDesk(id, "finish", finish), "");
  assert(await saveDesk(id, "finish", finish));
  assert(
    await saveDesk(
      id,
      "review",
      form({
        version: c.updatedAt.toISOString(),
        type: "Queja",
        text: "privada",
      }),
    ),
  );
  console.log(
    "PASS alta concurrente, expediente, financiera, identidad, búsqueda, versión, tarea",
  );
  await login(cc);
  assert(!(await createCustomerAction({ nombre: tag, telefono: phone })).ok);
  await db.user.update({
    where: { id: cc.id },
    data: { commercialBranches: { connect: { id: a.id } } },
  });
  assert.equal((await getCurrentUserSession())?.branchId, a.code);
  assert(
    !(
      await createCustomerAction({
        nombre: tag,
        telefono: phone,
        branchCode: b.code,
      })
    ).ok,
  );
  assert.equal(
    await saveDesk(
      id,
      "owner",
      form({
        version: c.updatedAt.toISOString(),
        owner: cc.id,
        priority: "ALTA",
      }),
    ),
    "",
  );
  await login(admin);
  c = await read();
  assert.equal(
    await saveDesk(
      id,
      "review",
      form({
        version: c.updatedAt.toISOString(),
        type: "Queja",
        text: "privada",
      }),
    ),
    "",
  );
  assert.equal(
    await db.whatsAppMessage.count({ where: { customerId: id } }),
    0,
  );
  const echo = collectWhatsAppEvents({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "smb_message_echoes",
            value: {
              message_echoes: [
                { id: tag, to: phone, type: "text", text: { body: "Eco" } },
              ],
            },
          },
        ],
      },
    ],
  });
  assert.equal(echo.inbound.length, 1);
  await Promise.all([
    ingestInboundMessage(echo.inbound[0]),
    ingestInboundMessage(echo.inbound[0]),
  ]);
  const msgs = await db.whatsAppMessage.findMany({ where: { customerId: id } });
  assert.equal(msgs.length, 1);
  assert.equal(msgs[0].origin, "APP");
  assert.equal(msgs[0].senderId, null);
  console.log("PASS alcance, atención, notas privadas, eco duplicado");
  const revoke = form({
    id: cc.id,
    role: cc.role,
    name: cc.name,
    branch: a.id,
    active: "on",
    reason: "Revisión de sede",
  });
  const before = await planTeam(revoke);
  assert(before.token);
  assert((await planTeam(revoke, before.token)).error);
  const move = form({
    id: seller.id,
    role: seller.role,
    name: seller.name,
    department: "Comercial",
    branch: b.id,
    active: "on",
    move: "on",
    reason: "Ensayo local",
  });
  const conflict = await planTeam(move);
  assert.equal(conflict.rows?.[0].status, "Conflicto");
  assert((await planTeam(move, conflict.token)).error);
  assert.equal(
    await saveDesk(
      id,
      "owner",
      form({
        version: c.updatedAt.toISOString(),
        owner: seller.id,
        priority: "ALTA",
      }),
    ),
    "",
  );
  const moto = await db.motorcycleUnit.create({
    data: {
      branchId: a.id,
      name: tag,
      brand: tag,
      model: tag,
      year: 2026,
      chassisNumber: tag,
      entryDate: new Date(),
    },
  });
  const sale = await db.sale.create({
    data: {
      saleNumber: tag,
      customerId: id,
      motorcycleUnitId: moto.id,
      branchId: a.id,
      sellerId: seller.id,
    },
  });
  const preview = await planTeam(move);
  assert.equal(preview.rows?.[0].status, "Trasladar");
  const confirmed = await Promise.all([
    planTeam(move, preview.token),
    planTeam(move, preview.token),
  ]);
  assert.equal(confirmed.filter((r) => r.done).length, 1);
  c = await read();
  assert.deepEqual(await db.sale.findUnique({ where: { id: sale.id } }), sale);
  assert.equal(c.branchId, b.id);
  assert.equal(c.customerFiles[0].branchId, b.id);
  assert(
    c.activities.every(
      (t) => t.branchId === (t.status === "PENDIENTE" ? b.id : a.id),
    ),
  );
  assert.equal(
    await db.whatsAppMessage.count({ where: { customerId: id } }),
    1,
  );
  assert(
    await saveDesk(
      id,
      "owner",
      form({
        version: c.updatedAt.toISOString(),
        owner: cc.id,
        priority: "MEDIA",
      }),
    ),
  );
  const archive = {
    kind: "customer" as const,
    id,
    updatedAt: c.updatedAt.toISOString(),
    reason: "Ensayo",
  };
  assert(
    (await manageCrmRecordAction({ ...archive, operation: "archive" })).ok,
  );
  assert(
    (
      await manageCrmRecordAction({
        ...archive,
        updatedAt: (await read()).updatedAt.toISOString(),
        operation: "restore",
      })
    ).ok,
  );
  console.log(
    "PASS conflicto, dos confirmaciones, cartera, archivo y restauración",
  );
  const old = { name: tag, phone, phoneNormalized: phone, branchId: b.id };
  await assert.rejects(
    db.$transaction(async (tx) => {
      const tmp = await tx.customer.create({ data: old });
      await initialFile(tx, tmp, "missing-actor");
    }),
  );
  assert.equal(
    await db.customer.count({ where: { name: tag, branchId: b.id } }),
    1,
  );
  await db.customer.create({ data: old });
  assert.equal((await backfill(admin.id, "preview", b.id)).missing, 1);
  assert((await backfill(admin.id, "rehearse", b.id)).rolledBack);
  assert.equal((await backfill(admin.id, "apply", b.id)).created, 1);
  assert.equal((await backfill(admin.id, "apply", b.id)).created, 0);
  assert.equal((await read()).customerFiles.length, 1);
  const excluded = await db.customer.create({
    data: { ...old, branchId: a.id, assignedSellerId: seller.id },
  });
  const previous = await db.customerFile.create({
    data: {
      customerId: excluded.id,
      sellerId: seller.id,
      branchId: a.id,
      fileNumber: tag,
    },
  });
  const after = {
    level: "personal" as const,
    userId: seller.id,
    branchCode: b.code,
  };
  assert.equal(await getCustomerDetail(after, excluded.id), null);
  assert.equal(await getCustomerFileDetail(after, previous.id), null);
  assert.equal(await canAccessCustomerFile(after, previous.id), false);
  console.log(
    "PASS venta histórica intacta, sede excluida y revocación de sucursal con atención abierta",
  );
  await db.user.update({ where: { id: seller.id }, data: { isActive: false } });
  await login(seller);
  assert.equal(await getCurrentUserSession(), null);
  console.log(
    "PASS fallo atómico, simulación, rollback, aplicación, reejecución y revocación",
  );
} finally {
  await db.$disconnect();
}
