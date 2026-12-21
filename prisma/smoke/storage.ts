import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { getPrisma } from "@/server/db/prisma";
import { readStoredFileAsDataUri, storeUploadedFile } from "@/server/storage/service";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, "/motomas_finance_test");

const db = getPrisma();
const tag = `storage-${randomUUID()}`;
const branch = await db.branch.create({ data: { code: tag, name: tag } });
const user = await db.user.create({ data: { email: `${tag}@test.invalid`, name: tag, passwordHash: "not-a-login", role: "ADMIN" } });
const originalFetch = globalThis.fetch;
const objects = new Map<string, Uint8Array<ArrayBuffer>>();
let calls = 0;
let unavailable = false;

function upload(content: string) {
  return storeUploadedFile({
    file: new File([content], "prueba.pdf", { type: "application/pdf" }),
    allowedMimeTypes: ["application/pdf"], branchId: branch.id, uploadedById: user.id,
  });
}

try {
  process.env.STORAGE_ADAPTER = "postgres";
  const old = await upload("%PDF-old");
  assert.ok(old.ok);
  assert.deepEqual(await upload("%PDF-old"), { ...old, deduped: true });
  Object.assign(process.env, {
    STORAGE_ADAPTER: "object-mirror",
    STORAGE_OBJECT_ENDPOINT: "https://storage.test.invalid",
    STORAGE_OBJECT_BUCKET: "private-test",
    STORAGE_OBJECT_REGION: "us-east-1",
    STORAGE_OBJECT_ACCESS_KEY_ID: "test-access-key",
    STORAGE_OBJECT_SECRET_ACCESS_KEY: "test-secret-key",
  });
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    assert.equal(new URL(request.url).origin, "https://storage.test.invalid");
    assert.ok(request.headers.get("authorization")?.startsWith("AWS4-HMAC-SHA256 "));
    calls++;
    const path = new URL(request.url).pathname;
    if (unavailable) return new Response(null, { status: 503 });
    if (request.method === "PUT") {
      objects.set(path, new Uint8Array(await request.arrayBuffer()));
      return new Response(null, { status: 200 });
    }
    const data = objects.get(path);
    return data ? new Response(data) : new Response(null, { status: 404 });
  };
  const uri = (value: string) => `data:application/pdf;base64,${Buffer.from(value).toString("base64")}`;
  assert.equal(await readStoredFileAsDataUri(old.storedFileId), uri("%PDF-old"));
  const current = await upload("%PDF-new");
  assert.ok(current.ok);
  const object = `/private-test/motomas/stored-files/${current.storedFileId}`;
  assert.equal(Buffer.from(objects.get(object)!).toString(), "%PDF-new");
  assert.equal(await readStoredFileAsDataUri(current.storedFileId), uri("%PDF-new"));

  objects.set(object, new TextEncoder().encode("%PDF-bad"));
  assert.equal(await readStoredFileAsDataUri(current.storedFileId), uri("%PDF-new"));
  unavailable = true;
  const fallback = await upload("%PDF-fallback");
  assert.ok(fallback.ok);
  process.env.STORAGE_ADAPTER = "postgres";
  const previous = calls;
  assert.equal(await readStoredFileAsDataUri(fallback.storedFileId), uri("%PDF-fallback"));
  assert.equal(await readStoredFileAsDataUri(current.storedFileId), uri("%PDF-new"));
  assert.equal(calls, previous);
  console.log("OK archivos históricos, deduplicación, copia de objetos, integridad y rollback a PostgreSQL");
} finally {
  globalThis.fetch = originalFetch;
  await db.storedFile.deleteMany({ where: { branchId: branch.id } });
  await db.user.delete({ where: { id: user.id } });
  await db.branch.delete({ where: { id: branch.id } });
  await db.$disconnect();
}
