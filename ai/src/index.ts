import { WorkerEntrypoint } from 'cloudflare:workers';
import type { IAIService, ReadingAnswer } from '@akeed/shared/reading';
import { answer } from './core/answer.ts';
import type { Env } from './core/config.ts';

/** Photo in, values and yellow marks out. It has no address: only backend/ can call it. */
export default class AkeedAI extends WorkerEntrypoint<Env> implements IAIService {
  read(photo: Uint8Array, seconds?: number): Promise<ReadingAnswer> {
    return answer(this.env, photo, seconds);
  }

  override fetch(): Response {
    return new Response(null, { status: 404 });
  }
}
