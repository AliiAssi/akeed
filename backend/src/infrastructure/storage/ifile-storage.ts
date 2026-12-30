export interface IFileStorage {
  /** Keeps the file and returns the key to find it again. */
  save(data: Uint8Array): Promise<string>;
  read(key: string): Promise<Uint8Array | null>;
  delete(key: string): Promise<void>;
  /** The keys that start with `start`, of files saved before this moment. */
  savedBefore(start: string, moment: string): Promise<string[]>;
}
