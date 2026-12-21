import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";

import type { NewStoredFile, StorageAdapter, StoredFileIdentity } from "@/server/storage/adapter";
import { PostgresStorageAdapter } from "@/server/storage/postgres-adapter";
import { MAX_UPLOAD_BYTES } from "@/server/storage/shared";

const TIMEOUT_MS = 2_000;

export function createObjectStorageAdapter(postgres: PostgresStorageAdapter): StorageAdapter {
  const { STORAGE_OBJECT_ENDPOINT, STORAGE_OBJECT_BUCKET, STORAGE_OBJECT_REGION,
    STORAGE_OBJECT_ACCESS_KEY_ID, STORAGE_OBJECT_SECRET_ACCESS_KEY, STORAGE_OBJECT_SESSION_TOKEN } = process.env;
  if (!STORAGE_OBJECT_ENDPOINT || !STORAGE_OBJECT_BUCKET || !STORAGE_OBJECT_REGION ||
      !STORAGE_OBJECT_ACCESS_KEY_ID || !STORAGE_OBJECT_SECRET_ACCESS_KEY) {
    throw new Error("Falta configurar el almacenamiento de objetos.");
  }
  const endpoint = new URL(STORAGE_OBJECT_ENDPOINT);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("El almacenamiento de objetos requiere un endpoint HTTPS sin credenciales en la URL.");
  }
  if (!/^[a-z0-9][a-z0-9._-]+$/.test(STORAGE_OBJECT_BUCKET)) {
    throw new Error("Nombre de bucket de almacenamiento inválido.");
  }
  endpoint.pathname = `${endpoint.pathname.replace(/\/$/, "")}/${STORAGE_OBJECT_BUCKET}/motomas/stored-files/`;

  const client = new AwsClient({
    accessKeyId: STORAGE_OBJECT_ACCESS_KEY_ID,
    secretAccessKey: STORAGE_OBJECT_SECRET_ACCESS_KEY,
    sessionToken: STORAGE_OBJECT_SESSION_TOKEN || undefined,
    region: STORAGE_OBJECT_REGION,
    service: "s3",
    retries: 0,
  });
  return new ObjectStorageAdapter(postgres, client, endpoint);
}

/** Mirrors new uploads while PostgreSQL retains a complete, reversible copy. */
class ObjectStorageAdapter implements StorageAdapter {
  private readonly postgres: PostgresStorageAdapter;
  private readonly client: AwsClient;
  private readonly endpoint: URL;

  constructor(
    postgres: PostgresStorageAdapter,
    client: AwsClient,
    endpoint: URL,
  ) {
    this.postgres = postgres;
    this.client = client;
    this.endpoint = endpoint;
  }

  findReusableId(file: StoredFileIdentity) {
    return this.postgres.findReusableId(file);
  }

  async create(file: NewStoredFile) {
    const id = await this.postgres.create(file);
    try {
      const response = await this.request(id, {
        method: "PUT",
        headers: { "content-type": file.mimeType, "x-amz-content-sha256": file.checksumSha256 },
        body: file.data,
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch {
      console.warn("No se pudo replicar un archivo. La copia permanece en PostgreSQL.");
    }
    return id;
  }

  async read(id: string) {
    const meta = await this.postgres.metadata(id);
    if (!meta) return null;
    try {
      if (meta.sizeBytes > 0 && meta.sizeBytes <= MAX_UPLOAD_BYTES) {
        const response = await this.request(id, { method: "GET" });
        if (response.status === 404) {
          await response.body?.cancel();
        } else {
          if (!response.ok) {
            await response.body?.cancel();
            throw new Error(`HTTP ${response.status}`);
          }
          const data = await readExactBytes(response, meta.sizeBytes);
          if (createHash("sha256").update(data).digest("hex") !== meta.checksumSha256) {
            throw new Error("El contenido replicado no coincide con el archivo original.");
          }
          return { mimeType: meta.mimeType, data };
        }
      }
    } catch {
      console.warn("No se pudo leer la copia de objetos. Se leerá el archivo de PostgreSQL.");
    }
    return this.postgres.read(id);
  }

  private request(id: string, input: RequestInit) {
    const object = new URL(this.endpoint);
    object.pathname += encodeURIComponent(id);
    return this.client.fetch(object, {
      ...input,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }
}

async function readExactBytes(response: Response, size: number) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("La respuesta de objetos no contiene bytes.");
  const bytes = new Uint8Array(size);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > size) {
        await reader.cancel();
        throw new Error("El objeto excede el tamaño registrado.");
      }
      bytes.set(value, offset);
      offset += value.length;
    }
  } finally {
    reader.releaseLock();
  }
  if (offset !== size) throw new Error("El tamaño del objeto no coincide con el registrado.");
  return bytes;
}
