import { Container } from '@akeed/shared/container';
import { type LogSink, consoleSink, createLogger } from '@akeed/shared/logging';
import type { ReadingAnswer } from '@akeed/shared/reading';
import type { Env } from './config.ts';
import { AppError } from './errors.ts';
import { type Registry, configure } from './registry.ts';

export type Prepare = (container: Container<Registry>) => void;

/** One read, from the photo to the answer. `prepare` lets the tests replace the models. */
export async function answer(
  env: Env, photo: Uint8Array, seconds?: number, prepare: Prepare = () => {},
): Promise<ReadingAnswer> {
  const warnings: ReadingAnswer['warnings'] = [];
  const keepWarnings: LogSink = (level, message, fields) => {
    if (level !== 'info') warnings.push({ message, problem: String(fields.problem ?? '') });
  };
  const container = configure(new Container<Registry>(), env, createLogger(consoleSink, keepWarnings));
  prepare(container);
  try {
    return { ok: true, reading: await container.resolve('readingService').read(photo, seconds), warnings };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return { ok: false, code: error.code, message: error.message, warnings };
  }
}
