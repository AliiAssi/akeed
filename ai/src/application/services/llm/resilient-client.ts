import { VisionUnavailableError } from '../../../core/errors.ts';
import type { PhotoDTO, VisionReplyDTO } from '../../dtos/vision-dto.ts';
import type { IVisionClient } from '../../iservices/llm/ivision-client.ts';

export type Sleep = (seconds: number, signal?: AbortSignal) => Promise<void>;

export const sleep: Sleep = (seconds, signal) =>
  new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const stop = () => {
      clearTimeout(timer);
      reject(signal?.reason as Error);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, seconds * 1000);
    signal?.addEventListener('abort', stop, { once: true });
  });

/**
 * Tries again after a passing problem. Reading runs in the background, so it can wait out a limit
 * per minute, but not one per day.
 */
export class ResilientVisionClient implements IVisionClient {
  readonly name: string;
  private readonly attempts: number;
  private readonly firstWait: number;
  private readonly maxWait: number;
  private readonly sleep: Sleep;

  constructor(
    private readonly inner: IVisionClient,
    options: { attempts?: number; firstWait?: number; maxWait?: number; sleep?: Sleep } = {},
  ) {
    this.name = inner.name;
    this.attempts = options.attempts ?? 4;
    this.firstWait = options.firstWait ?? 2;
    this.maxWait = options.maxWait ?? 65;
    this.sleep = options.sleep ?? sleep;
  }

  async ask(prompt: string, photo: PhotoDTO, signal?: AbortSignal): Promise<VisionReplyDTO> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.inner.ask(prompt, photo, signal);
      } catch (error) {
        if (!(error instanceof VisionUnavailableError)) throw error;
        const wait = Math.max(error.retryAfter, this.firstWait * 2 ** attempt);
        if (!error.retryable || attempt + 1 >= this.attempts || wait > this.maxWait) throw error;
        await this.sleep(wait, signal);
      }
    }
  }
}
