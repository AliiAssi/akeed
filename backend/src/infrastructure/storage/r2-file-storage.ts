import type { IFileStorage } from './ifile-storage.ts';

/** Photos in a private Cloudflare R2 bucket. Never public: the app sends them itself. */
export class R2FileStorage implements IFileStorage {
  constructor(private readonly bucket: R2Bucket) {}

  async save(data: Uint8Array): Promise<string> {
    const key = crypto.randomUUID();
    await this.bucket.put(`uploads/${key}`, data);
    return key;
  }

  async read(key: string): Promise<Uint8Array | null> {
    const file = await this.bucket.get(`uploads/${key}`);
    return file && new Uint8Array(await file.arrayBuffer());
  }

  async delete(key: string): Promise<void> {
    await this.bucket.delete(`uploads/${key}`);
  }
}
