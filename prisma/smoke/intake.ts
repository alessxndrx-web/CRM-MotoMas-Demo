import assert from "node:assert/strict";
import { migrateIntake } from "@/server/crm/lead-migration";
import { getPrisma } from "@/server/db/prisma";
if (process.env.DATABASE_URL !== "postgresql://crm@127.0.0.1:55689/crmtest")
  throw Error("Test only");
const db = getPrisma();
try {
  const tag = crypto.randomUUID();
  const branch = await db.branch.create({ data: { name: tag, code: tag } });
  const branchId = branch.id;
  const admin = await db.user.create({
    data: {
      name: tag,
      email: tag + "@example.invalid",
      role: "ADMIN",
      passwordHash: "disabled",
    },
  });
  const base = String(Math.floor(1e6 + Math.random() * 8e6));
  const add = (phone: string) =>
    db.lead.create({
      data: {
        name: tag,
        trackingCode: crypto.randomUUID(),
        branchId,
        phone,
        status: "INTERESADO",
      },
    });
  const l = await add("7" + base);
  await add("8" + base);
  await add("005058" + base);
  await add("1");
  const m = await db.whatsAppMessage.create({
    data: {
      leadId: l.id,
      phone: "505" + l.phone,
      direction: "ENTRANTE",
      status: "ENTREGADO",
    },
  });
  const a = await db.activity.create({
    data: {
      branchId,
      type: "NOTA",
      status: "COMPLETADA",
      leadId: l.id,
      description: tag,
    },
  });
  const preview = await migrateIntake(admin.id, "preview", branchId);
  assert.equal(preview.ready, 1);
  assert.equal(preview.conflicts.length, 3);
  const trial = await migrateIntake(admin.id, "rehearse", branchId);
  assert(trial.rolledBack);
  assert.equal(trial.created, 1);
  assert.equal(await db.customer.count({ where: { branchId } }), 0);
  assert.equal(
    (await db.whatsAppMessage.findUniqueOrThrow({ where: { id: m.id } }))
      .customerId,
    null,
  );
  const done = await migrateIntake(admin.id, "apply", branchId);
  assert.equal(done.created, 1);
  assert.equal(done.messages, 1);
  assert.equal(done.activities, 1);
  const c = await db.customer.findFirstOrThrow({
    where: { branchId },
    include: { customerFiles: true },
  });
  assert.deepEqual(await db.lead.findUnique({where:{id:l.id}}),{...l,customerId:c.id})
  assert.equal(c.customerFiles.length, 1);
  assert.equal(c.customerFiles[0].commercialStage, "Interesado");
  assert.deepEqual(
    await db.whatsAppMessage.findUnique({ where: { id: m.id } }),
    { ...m, customerId: c.id },
  );
  assert.deepEqual(await db.activity.findUnique({ where: { id: a.id } }), {
    ...a,
    customerId: c.id,
  });
  assert.equal((await migrateIntake(admin.id, "apply", branchId)).created, 0);
  assert.equal(await db.customerFile.count({ where: { branchId } }), 1);
  console.log(
    "PASS vista previa, conflictos, reversión, historial, etapa y reejecución",
  );
} finally {
  await db.$disconnect();
}
