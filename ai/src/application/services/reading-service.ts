import { Buffer } from 'node:buffer';
import { photoType } from '@akeed/shared/photo';
import type { Logger } from '@akeed/shared/logging';
import type { Reading } from '@akeed/shared/reading';
import {
  AppError, BadFileError, DailyLimitError, UnusableReplyError, VisionUnavailableError,
} from '../../core/errors.ts';
import { CHECK_READ, FIRST_READ } from '../../core/prompts.ts';
import type { PhotoDTO, VisionReplyDTO } from '../dtos/vision-dto.ts';
import type { IReadingService } from '../iservices/ireading-service.ts';
import type { IVisionClient } from '../iservices/llm/ivision-client.ts';
import { findFlags, findOtherValues } from './reading/flag-rule.ts';
import { parseReply } from './reading/parser.ts';

export class ReadingService implements IReadingService {
  constructor(
    private readonly models: IVisionClient[],
    private readonly secondsPerModel: number,
    private readonly logger: Logger,
  ) {}

  async read(data: Uint8Array, seconds?: number): Promise<Reading> {
    const started = Date.now();
    const photo = toPhoto(data);
    const problems: AppError[] = [];
    for (const model of this.models) {
      let each = this.secondsPerModel;
      if (seconds !== undefined) {
        // A little less, so that our answer still arrives in time
        const left = 0.95 * seconds - (Date.now() - started) / 1000;
        // Half for this one: the first model is the best and the slowest
        each = Math.min(each, model === this.models.at(-1) ? left : left / 2);
      }
      try {
        return await this.readWith(model, photo, each);
      } catch (error) {
        if (!(error instanceof VisionUnavailableError || error instanceof UnusableReplyError)) throw error;
        this.logger.warn(`${model.name} could not read an invoice`, { problem: error.message });
        problems.push(error);
      }
    }
    // "Come back tomorrow" is only true if no model can be tried again sooner
    throw problems.find((problem) => !(problem instanceof DailyLimitError)) ?? (problems[0] as AppError);
  }

  /** Both reads by the same model: comparing two different models was never measured. */
  protected async readWith(model: IVisionClient, photo: PhotoDTO, seconds: number): Promise<Reading> {
    const stop = new AbortController();
    const slow = new VisionUnavailableError(`no answer in ${Math.round(seconds)}s`);
    const timer = setTimeout(() => stop.abort(slow), Math.max(0, seconds * 1000));
    const stopped = new Promise<never>((_, reject) => {
      stop.signal.addEventListener('abort', () => reject(stop.signal.reason as Error), { once: true });
    });
    const asks = [FIRST_READ, CHECK_READ].map((prompt) => model.ask(prompt, photo, stop.signal));
    let replies: VisionReplyDTO[];
    try {
      replies = await Promise.race([Promise.all(asks), stopped]);
    } finally {
      clearTimeout(timer);
      stopped.catch(() => {});
      stop.abort(slow); // when one fails, the other must not go on using the quota
    }

    const [first, check] = replies as [VisionReplyDTO, VisionReplyDTO];
    const [a, b] = [parseReply(first.text), parseReply(check.text)];
    if (!a || !b) {
      throw new UnusableReplyError(
        `The model's reply could not be used (finish: ${first.finish}, ${check.finish})`,
      );
    }
    const reading: Reading = {
      invoice: a,
      flags: findFlags(a, b),
      other_values: findOtherValues(a, b),
      model: first.model,
      seconds: Math.max(first.seconds, check.seconds),
      tokens: first.totalTokens + check.totalTokens,
    };
    this.logger.info('read an invoice', {
      lines: a.lines.length,
      flags: Object.keys(reading.flags).length,
      seconds: reading.seconds,
      used: reading.tokens,
      model: reading.model,
    });
    return reading;
  }
}

export function toPhoto(data: Uint8Array): PhotoDTO {
  const type = photoType(data);
  if (!type) throw new BadFileError('This file is not a JPEG or PNG picture');
  const base64 = Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('base64');
  return Buffer.from(`data:${type};base64,${base64}`, 'latin1');
}
