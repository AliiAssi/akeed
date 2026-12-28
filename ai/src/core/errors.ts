import type { ReadingProblem } from '@akeed/shared/reading';

export class AppError extends Error {
  constructor(
    readonly code: ReadingProblem,
    message: string,
  ) {
    super(message);
  }
}

export class BadFileError extends AppError {
  constructor(message: string) {
    super('bad_file', message);
  }
}

export class UnusableReplyError extends AppError {
  constructor(message: string) {
    super('unusable_reply', message);
  }
}

export class VisionUnavailableError extends AppError {
  readonly retryable: boolean;
  /** Seconds the model asked us to wait. */
  readonly retryAfter: number;

  constructor(message: string, options: { retryable?: boolean; retryAfter?: number; code?: ReadingProblem } = {}) {
    super(options.code ?? 'vision_unavailable', message);
    this.retryable = options.retryable ?? false;
    this.retryAfter = options.retryAfter ?? 0;
  }
}

export class DailyLimitError extends VisionUnavailableError {
  constructor(message: string) {
    super(message, { code: 'daily_limit' });
  }
}
