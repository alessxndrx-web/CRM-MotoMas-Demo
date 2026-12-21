export type StoredFileIdentity = {
  checksumSha256: string;
  branchId: string;
  sizeBytes: number;
  uploadedById: string | null;
  uploadedByCustomerId: string | null;
};

export type NewStoredFile = StoredFileIdentity & {
  originalName: string;
  mimeType: string;
  data: Uint8Array<ArrayBuffer>;
};

export type StoredFileContent = { mimeType: string; data: Uint8Array };

/** File identity and ownership stay behind the existing authorized service. */
export interface StorageAdapter {
  findReusableId(file: StoredFileIdentity): Promise<string | null>;
  create(file: NewStoredFile): Promise<string>;
  read(id: string): Promise<StoredFileContent | null>;
}
