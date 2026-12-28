import type { Logger } from '@akeed/shared/logging';
import type { IAIService, ReadingAnswer } from '@akeed/shared/reading';
import { ReadingFailedError } from '../../core/exceptions.ts';
import type { ReadingDTO } from '../dtos/invoice-dto.ts';
import type { IAIGateway } from '../iservices/iai-gateway.ts';
import { parseReading } from './invoices/values.ts';

export class AIGateway implements IAIGateway {
  constructor(
    private readonly ai: IAIService,
    private readonly logger: Logger,
  ) {}

  async readInvoice(photo: Uint8Array, seconds: number): Promise<ReadingDTO> {
    let answer: ReadingAnswer;
    try {
      answer = await inTime(this.ai.read(photo, seconds), seconds);
    } catch (error) {
      if (error instanceof ReadingFailedError) throw error;
      this.logger.error('the AI service did not answer', { problem: (error as Error).message });
      throw new ReadingFailedError('ai_unavailable');
    }
    // It has no alerts of its own
    for (const { message, problem } of answer.warnings) this.logger.warn(message, { problem });
    if (!answer.ok) throw new ReadingFailedError(answer.code);
    return parseReading(answer.reading);
  }
}

async function inTime<T>(work: Promise<T>, seconds: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ReadingFailedError('timeout')), seconds * 1000);
  });
  try {
    return await Promise.race([work, tooLate]);
  } finally {
    clearTimeout(timer);
  }
}
