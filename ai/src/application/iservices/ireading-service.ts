import type { Reading } from '@akeed/shared/reading';

export interface IReadingService {
  /** `seconds`: how long the caller can wait for all models together. Throws an AppError. */
  read(photo: Uint8Array, seconds?: number): Promise<Reading>;
}
