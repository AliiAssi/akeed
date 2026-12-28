import type { ReadingDTO } from '../dtos/invoice-dto.ts';

export interface IAIGateway {
  /** `seconds`: how long to wait for the answer. Throws a ReadingFailedError. */
  readInvoice(photo: Uint8Array, seconds: number): Promise<ReadingDTO>;
}
