import { getPrisma } from "@/server/db/prisma";
import type { NewStoredFile, StorageAdapter, StoredFileIdentity } from "@/server/storage/adapter";

export class PostgresStorageAdapter implements StorageAdapter {
  async findReusableId(file: StoredFileIdentity) {
    const existing = await getPrisma().storedFile.findFirst({
      where: file,
      select: { id: true, expedienteDocument: true, reservationProof: true },
    });
    return existing && !existing.expedienteDocument && !existing.reservationProof
      ? existing.id
      : null;
  }

  async create(file: NewStoredFile) {
    const { id } = await getPrisma().storedFile.create({ data: file, select: { id: true } });
    return id;
  }

  async read(id: string) {
    return getPrisma().storedFile.findUnique({
      where: { id },
      select: { mimeType: true, data: true },
    });
  }

  async metadata(id: string) {
    return getPrisma().storedFile.findUnique({
      where: { id },
      select: { mimeType: true, sizeBytes: true, checksumSha256: true },
    });
  }
}
