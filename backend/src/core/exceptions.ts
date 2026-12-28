import type { ReadingProblem } from '@akeed/shared/reading';

type Status = 401 | 403 | 404 | 409 | 422 | 429 | 502 | 503;

/** A problem to tell the person about. Everything else becomes "Internal server error". */
export class AppError extends Error {
  constructor(
    readonly status: Status,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string) {
    super(404, 'not_found', message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string, code = 'conflict', details?: unknown) {
    super(409, code, message, details);
  }
}

export class OpenQuestionsError extends ConflictError {
  constructor(parts: string[]) {
    super('Some values are still in doubt', 'open_questions', parts);
  }
}

export class MissingValuesError extends ConflictError {
  constructor(values: string[]) {
    super('Some values are missing', 'missing_values', values);
  }
}

export class PossibleDuplicateError extends ConflictError {
  constructor(invoiceIds: number[]) {
    super('This invoice looks already approved', 'possible_duplicate', invoiceIds);
  }
}

/** Google knows this person and we do not yet: ask what they are, then send it again. */
export class SignupNeededError extends ConflictError {
  constructor(person: { email: string; name: string }) {
    super('Is this a shop or an accountant?', 'signup_needed', person);
  }
}

export class AuthError extends AppError {
  constructor(message: string) {
    super(401, 'unauthorized', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string) {
    super(403, 'forbidden', message);
  }
}

export class TooManyAttemptsError extends AppError {
  constructor() {
    super(429, 'too_many_attempts', 'Too many wrong passwords. Please wait 15 minutes');
  }
}

export class GoogleUnavailableError extends AppError {
  constructor(message: string) {
    super(503, 'google_unavailable', message);
  }
}

export class BadFileError extends AppError {
  constructor(message: string) {
    super(422, 'bad_file', message);
  }
}

export class InvalidChangeError extends AppError {
  constructor(message: string, details: unknown) {
    super(422, 'invalid_change', message, details);
  }
}

export type ReadingFailure = ReadingProblem | 'ai_unavailable' | 'photo_missing' | 'timeout';

/** The invoice could not be read. `reason` is kept on the invoice. */
export class ReadingFailedError extends AppError {
  constructor(readonly reason: ReadingFailure) {
    super(502, 'reading_failed', `The invoice could not be read (${reason})`);
  }
}

export type GuestLimit = 'browser' | 'ip' | 'everybody';

/** No reads left today. "everybody": all guests together. */
export class GuestLimitError extends AppError {
  constructor(
    readonly limit: GuestLimit,
    resetsAt: string,
  ) {
    super(429, 'guest_limit', 'No free reads are left today', { limit, resets_at: resetsAt });
  }
}
