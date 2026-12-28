export interface IFileStorage {
  /** Keeps the file and returns the key to find it again. */
  save(data: Uint8Array): Promise<string>;
  read(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
}
