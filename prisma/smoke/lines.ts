import { attentionStats } from "@/server/whatsapp/metrics";
import { GET } from "@/app/api/crm/adjuntos/[messageId]/route";
import assert from "node:assert/strict";
import { getPrisma } from "@/server/db/prisma";
import {
  ingestInboundMessage,
  applyStatusUpdate,
  lastInboundAt,
} from "@/server/whatsapp/service";
import { branchLines } from "@/server/whatsapp/lines";
import { sendWhatsAppMessage } from "@/server/whatsapp/actions";
import { createSessionToken, SESSION_COOKIE_NAME } from "@/server/auth/session";
if (process.env.DATABASE_URL !== "postgresql://crm@127.0.0.1:55689/crmtest")
  throw Error("Test only");
const db = getPrisma();
const tag = crypto.randomUUID();
const phone = "5057" + String(Math.floor(Math.random() * 8e6 + 1e6));
const one = String(Date.now()),
  two = one + "2";
const old = globalThis.fetch;
let requests = 0;
globalThis.fetch = async (url) => {
  requests++;
  assert(String(url).endsWith("/" + one + "/messages"));
  return Response.json({ messages: [{ id: tag + "out" }] });
};
try {
  const a = await db.branch.create({ data: { name: tag, code: tag } });
  const b = await db.branch.create({
    data: { name: tag + "b", code: tag + "b" },
  });
  await db.messagingLine.createMany({
    data: [
      { id: one, label: "A", branchId: a.id, enabled: true },
      { id: two, label: "B", branchId: b.id, enabled: true },
    ],
  });
  const user = await db.user.create({
    data: {
      name: tag,
      email: tag + "@example.invalid",
      passwordHash: "disabled",
      branchId: a.id,
      role: "VENDEDOR",
    },
  });
  const token = await createSessionToken({
    uid: user.id,
    email: user.email,
    name: user.name,
    role: "Vendedor",
    roleEnum: user.role,
    branchId: a.code as never,
    branchName: a.name,
  });
  Object.assign(globalThis, {
    __motomasSmokeCookies: { [SESSION_COOKIE_NAME]: token },
  });
  const c = await db.customer.create({
    data: {
      name: tag,
      branchId: a.id,
      assignedSellerId: user.id,
      deskOwnerId: user.id,
      phone,
      phoneNormalized: phone,
    },
  });
  assert.deepEqual(
    (await branchLines(a.id)).map((l) => l.id),
    [one],
  );
  delete process.env.WHATSAPP_SEND_ENABLED;
  const inbound = {
    waMessageId: tag,
    from: phone,
    businessNumberId: one,
    type: "text",
    body: "Prueba",
  };
  await ingestInboundMessage(inbound);
  assert(await lastInboundAt(phone, one, c.id));
  assert.equal(await lastInboundAt(phone, two, c.id), null);
  const blocked = await ingestInboundMessage({
    ...inbound,
    businessNumberId: two,
    waMessageId: tag + "foreign",
  });
  assert.equal(
    (
      await db.whatsAppMessage.findUniqueOrThrow({
        where: { id: blocked.messageId },
      })
    ).customerId,
    null,
  );
  const callback = {
    waMessageId: tag + "out",
    status: "LEIDO" as const,
    rawStatus: "read",
    businessNumberId: one,
    recipientId: phone,
  };
  await Promise.all([applyStatusUpdate(callback), applyStatusUpdate(callback)]);
  assert.equal(
    await db.pendingMessageStatus.count({
      where: { waMessageId: callback.waMessageId },
    }),
    1,
  );
  process.env.WHATSAPP_SEND_ENABLED = "true";
  process.env["WHATSAPP_ACCESS_TOKEN_" + one] = "fixture";
  process.env["WHATSAPP_ACCESS_TOKEN_" + two] = "fixture";
  const input = {
    customerId: c.id,
    version: 0,
    line: one,
    phone,
    body: "Respuesta de prueba",
  };
  assert(!(await sendWhatsAppMessage({ ...input, line: two })).ok);
  const res = await Promise.all([
    sendWhatsAppMessage(input),
    sendWhatsAppMessage(input),
  ]);
  assert.equal(res.filter((r) => r.ok).length, 1);
  assert.equal(requests, 1);
  await applyStatusUpdate({
    ...callback,
    status: "ENTREGADO",
    rawStatus: "delivered",
  });
  const row = await db.whatsAppMessage.findUniqueOrThrow({
    where: { waMessageId: callback.waMessageId },
  });
  assert.equal(row.status, "LEIDO");
  assert.equal(row.senderId, user.id);
  assert.equal(row.businessNumberId, one);
  assert.equal(
    await db.pendingMessageStatus.count({
      where: { waMessageId: callback.waMessageId },
    }),
    0,
  );
  const content = new TextEncoder().encode("fixture");
  const sha256 = Buffer.from(
    await crypto.subtle.digest("SHA-256", content),
  ).toString("hex");
  await db.whatsAppMessage.update({
    where: { id: row.id },
    data: { mediaId: "12345", mediaType: "document" },
  });
  process.env.WHATSAPP_MEDIA_ENABLED = "true";
  globalThis.fetch = async (url) =>
    String(url).startsWith("https://graph.facebook.com/")
      ? Response.json({
          file_size: content.length,
          sha256,
          mime_type: "application/pdf",
          url: "https://lookaside.fbsbx.com/fixture",
        })
      : new Response(content);
  const download = () =>
    GET(new Request("http://localhost"), {
      params: Promise.resolve({ messageId: row.id }),
    });
  assert.equal(await (await download()).text(), "fixture");
  await db.user.update({ where: { id: user.id }, data: { branchId: b.id } });
  assert.equal((await download()).status, 404);
  await db.user.update({ where: { id: user.id }, data: { branchId: a.id } });
  globalThis.fetch = async () =>
    Response.json({
      file_size: content.length,
      sha256,
      mime_type: "application/pdf",
      url: "https://example.invalid/fixture",
    });
  assert.equal((await download()).status, 410);
  globalThis.fetch = async (url) =>
    String(url).startsWith("https://graph.facebook.com/")
      ? Response.json({
          file_size: content.length,
          sha256: "invalid",
          mime_type: "application/pdf",
          url: "https://lookaside.fbsbx.com/fixture",
        })
      : new Response(content);
  assert.equal((await download()).status, 410);
  assert.equal(await attentionStats(one), null);
  await db.user.update({ where: { id: user.id }, data: { role: "GERENTE" } });
  const stats = await attentionStats(one);
  assert.equal(stats?.answered, 1);
  assert.equal(stats?.pending, 0);
  assert.equal(await attentionStats(two).then((s) => s?.answered), 0);
  console.log(
    "PASS separación por línea, carrera de envío, recibo previo, duplicado y estado tardío",
  );
} finally {
  globalThis.fetch = old;
  await db.messagingLine.deleteMany({ where: { id: { in: [one, two] } } });
  await db.$disconnect();
}
