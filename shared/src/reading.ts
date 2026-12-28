import type { FlagReason, InvoiceValues, OtherValues } from './invoice.ts';

// What the ai service answers to the backend.

export interface Reading {
  invoice: InvoiceValues<number>;
  /** Part of the invoice ("date", "totals", "line 2", "line list"...) -> why it is in doubt. */
  flags: Record<string, FlagReason[]>;
  other_values: Record<string, OtherValues>;
  model: string;
  seconds: number;
  tokens: number;
}

export type ReadingProblem = 'bad_file' | 'daily_limit' | 'unusable_reply' | 'vision_unavailable';

/**
 * An answer and not an exception, because an error loses its type between two Workers.
 * `warnings` is what went wrong on the way, for our alerts: the first model failed, a key is missing.
 */
export type ReadingAnswer = { warnings: { message: string; problem?: string }[] } & (
  | { ok: true; reading: Reading }
  | { ok: false; code: ReadingProblem; message: string }
);

export interface IAIService {
  /** `seconds`: how long the caller can wait for all models together. */
  read(photo: Uint8Array, seconds?: number): Promise<ReadingAnswer>;
}
